import { h } from "./dom.js";

function decodeImage(file) {
  const bitmapOptions = { imageOrientation: "from-image" };
  if (window.createImageBitmap) {
    return createImageBitmap(file, bitmapOptions).catch(() => createImageBitmap(file));
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("この画像形式は読み込めません。JPEGまたはPNGで選んでください"));
    };
    image.src = url;
  });
}

function clampCrop(crop, bitmap, minimum) {
  let width = Math.max(minimum, Math.min(crop.w, bitmap.width));
  let height = Math.max(minimum, Math.min(crop.h, bitmap.height));
  let x = Math.max(0, Math.min(crop.x, bitmap.width - width));
  let y = Math.max(0, Math.min(crop.y, bitmap.height - height));
  return { x, y, w: width, h: height };
}

async function encodeCrop(bitmap, crop) {
  const maxEdge = 1600;
  const sx = Math.max(0, Math.round(crop.x));
  const sy = Math.max(0, Math.round(crop.y));
  const sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(crop.w)));
  const sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(crop.h)));
  const scale = Math.min(1, maxEdge / Math.max(sw, sh));
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outW, outH);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error("画像を書き出せませんでした"));
    }, "image/jpeg", 0.86);
  });
  return { blob, width: outW, height: outH };
}

export function openCropper(file) {
  return new Promise((resolve, reject) => {
    decodeImage(file).then((bitmap) => {
      const root = document.getElementById("modal-root");
      const minimum = Math.min(32, bitmap.width, bitmap.height);
      let crop = { x: 0, y: 0, w: bitmap.width, h: bitmap.height };
      let view = { x: 0, y: 0, w: 1, h: 1 };
      let settled = false;
      const stage = h("div", { class: "crop-stage" });
      const canvas = h("canvas", { class: "crop-image" });
      const box = h("div", { class: "crop-box" });
      for (const name of ["nw", "n", "ne", "e", "se", "s", "sw", "w"]) {
        box.append(h("i", { class: `crop-handle handle-${name}`, "data-handle": name }));
      }
      stage.append(canvas, box);
      const dialog = h("div", { class: "modal", role: "dialog", "aria-modal": "true" }, [
        h("div", { class: "dialog crop-dialog" }, [
          h("h2", { text: "写真をトリミング" }),
          h("p", { class: "help", text: "枠を動かして、残す範囲を決めます。縦長でも横長でも、そのままで保存できます。" }),
          stage,
          h("div", { class: "dialog-actions" }, [
            h("button", { type: "button", class: "btn secondary", id: "crop-ratio", text: "2:3にする" }),
            h("button", { type: "button", class: "btn secondary", id: "crop-wide", text: "3:2にする" }),
            h("button", { type: "button", class: "btn secondary", id: "crop-full", text: "全体" }),
            h("button", { type: "button", class: "btn", id: "crop-use", text: "この範囲で使う" }),
            h("button", { type: "button", class: "btn ghost", id: "crop-cancel", text: "やめる" }),
          ]),
        ]),
      ]);

      function finish(result) {
        if (settled) return;
        settled = true;
        bitmap.close?.();
        document.removeEventListener("keydown", onKey);
        window.removeEventListener("resize", layout);
        dialog.remove();
        document.body.classList.remove("modal-open");
        resolve(result);
      }

      function onKey(event) {
        if (event.key === "Escape") finish(null);
      }

      function layout() {
        const stageWidth = stage.clientWidth;
        const stageHeight = stage.clientHeight;
        if (!stageWidth || !stageHeight) return;
        const scale = Math.min(stageWidth / bitmap.width, stageHeight / bitmap.height);
        view = {
          x: (stageWidth - bitmap.width * scale) / 2,
          y: (stageHeight - bitmap.height * scale) / 2,
          w: bitmap.width * scale,
          h: bitmap.height * scale,
        };
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.round(view.w * ratio));
        canvas.height = Math.max(1, Math.round(view.h * ratio));
        canvas.style.left = `${view.x}px`;
        canvas.style.top = `${view.y}px`;
        canvas.style.width = `${view.w}px`;
        canvas.style.height = `${view.h}px`;
        const context = canvas.getContext("2d");
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.drawImage(bitmap, 0, 0, view.w, view.h);
        position();
      }

      function position() {
        const scale = view.w / bitmap.width;
        box.style.left = `${view.x + crop.x * scale}px`;
        box.style.top = `${view.y + crop.y * scale}px`;
        box.style.width = `${crop.w * scale}px`;
        box.style.height = `${crop.h * scale}px`;
      }

      function setAspect(widthOverHeight) {
        let width = bitmap.width;
        let height = width / widthOverHeight;
        if (height > bitmap.height) {
          height = bitmap.height;
          width = height * widthOverHeight;
        }
        crop = clampCrop({
          x: (bitmap.width - width) / 2,
          y: (bitmap.height - height) / 2,
          w: width,
          h: height,
        }, bitmap, minimum);
        position();
      }

      let drag = null;
      box.addEventListener("pointerdown", (event) => {
        const handle = event.target.dataset?.handle || "move";
        drag = { handle, x: event.clientX, y: event.clientY, crop: { ...crop } };
        box.setPointerCapture(event.pointerId);
        event.preventDefault();
      });
      box.addEventListener("pointermove", (event) => {
        if (!drag) return;
        const scale = bitmap.width / view.w;
        const dx = (event.clientX - drag.x) * scale;
        const dy = (event.clientY - drag.y) * scale;
        const start = drag.crop;
        let next = { ...start };
        if (drag.handle === "move") {
          next.x = start.x + dx;
          next.y = start.y + dy;
        } else {
          if (drag.handle.includes("w")) {
            next.x = start.x + dx;
            next.w = start.w - dx;
          }
          if (drag.handle.includes("e")) next.w = start.w + dx;
          if (drag.handle.includes("n")) {
            next.y = start.y + dy;
            next.h = start.h - dy;
          }
          if (drag.handle.includes("s")) next.h = start.h + dy;
        }
        crop = clampCrop(next, bitmap, minimum);
        position();
      });
      function endDrag() { drag = null; }
      box.addEventListener("pointerup", endDrag);
      box.addEventListener("pointercancel", endDrag);

      dialog.querySelector("#crop-ratio").addEventListener("click", () => setAspect(2 / 3));
      dialog.querySelector("#crop-wide").addEventListener("click", () => setAspect(3 / 2));
      dialog.querySelector("#crop-full").addEventListener("click", () => {
        crop = { x: 0, y: 0, w: bitmap.width, h: bitmap.height };
        position();
      });
      dialog.querySelector("#crop-use").addEventListener("click", () => {
        encodeCrop(bitmap, crop).then(finish).catch((error) => {
          if (settled) return;
          settled = true;
          bitmap.close?.();
          document.removeEventListener("keydown", onKey);
          window.removeEventListener("resize", layout);
          dialog.remove();
          document.body.classList.remove("modal-open");
          reject(error instanceof Error ? error : new Error("画像を書き出せませんでした"));
        });
      });
      dialog.querySelector("#crop-cancel").addEventListener("click", () => finish(null));
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) finish(null);
      });
      document.addEventListener("keydown", onKey);
      window.addEventListener("resize", layout);
      document.body.classList.add("modal-open");
      root.append(dialog);
      requestAnimationFrame(layout);
    }).catch((error) => {
      reject(error instanceof Error ? error : new Error("この画像形式は読み込めません。JPEGまたはPNGで選んでください"));
    });
  });
}
