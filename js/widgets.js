import { ask, h, toast } from "./dom.js";
import { isDirty, setDirty } from "./router.js";
import { store } from "./store.js";
import { safeHttpUrl, xLabel } from "./util.js";

export function eventSwitcher({ allowAdd = true } = {}) {
  const current = store.selectedEvent();
  const select = h("select", { id: "event-switch", "aria-label": "表示するコミケ" });
  for (const name of store.eventNames()) {
    select.append(h("option", { value: name, text: name }));
  }
  select.value = current;
  const add = allowAdd ? h("input", {
    id: "event-add",
    placeholder: "C110",
    maxlength: "20",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    "aria-label": "追加するコミケ",
  }) : null;

  async function changeTo(name) {
    const next = String(name || "").trim();
    if (!next || next === store.selectedEvent()) {
      select.value = store.selectedEvent();
      return;
    }
    if (isDirty()) {
      const ok = await ask("保存していない入力があります。切り替えると、この画面の入力は破棄されます。", "切り替える");
      if (!ok) {
        select.value = store.selectedEvent();
        return;
      }
      setDirty(false);
    }
    try {
      await store.selectEvent(next);
      document.dispatchEvent(new CustomEvent("app-render"));
    } catch (error) {
      select.value = store.selectedEvent();
      toast(error.message || "切り替えられませんでした");
    }
  }

  select.addEventListener("change", () => changeTo(select.value));
  return h("div", { class: "event-switch" }, [
    h("label", { class: "field" }, [
      h("span", { text: "表示するコミケ" }),
      select,
    ]),
    allowAdd ? h("label", { class: "field" }, [
      h("span", { text: "別の回を追加" }),
      add,
    ]) : null,
    allowAdd ? h("button", {
      type: "button",
      class: "btn secondary",
      text: "追加して表示",
      onclick: () => changeTo(add.value),
    }) : null,
  ]);
}

export function field(label, control, help) {
  return h("label", { class: "field" }, [
    h("span", { text: label }),
    control,
    help ? h("small", { class: "help", text: help }) : null,
  ]);
}

function markWide(image, node) {
  const apply = () => {
    if (!(image.naturalWidth > image.naturalHeight)) return;
    node.classList.add("is-wide");
    if (node.classList.contains("cover")) {
      node.style.aspectRatio = `${image.naturalWidth} / ${image.naturalHeight}`;
    }
  };
  if (image.complete && image.naturalWidth) apply();
  else image.addEventListener("load", apply, { once: true });
}

export function coverNode(photoId, alt, className = "") {
  const node = h("div", { class: `cover ${className}`.trim() });
  if (!photoId) {
    node.classList.add("is-empty");
    node.append(h("span", { text: "表紙なし" }));
    return node;
  }
  const image = h("img", { alt: alt || "本の写真" });
  node.append(image);
  store.photoUrl(photoId).then((url) => {
    if (!node.isConnected) return;
    if (url) {
      image.src = url;
      markWide(image, node);
    } else node.classList.add("is-empty");
  });
  return node;
}

export function bookGrid(items, emptyText) {
  if (!items.length) return h("p", { class: "empty", text: emptyText || "関連する本はまだありません" });
  return h("ul", { class: "book-grid" }, items.map((book) => h("li", {}, [
    h("a", { class: "book-card", href: `#/books/${book.id}` }, [
      coverNode(book.photoId || book.photoIds?.[0], book.title),
      h("span", { class: "book-title", text: book.title }),
      h("span", { class: "book-sub", text: store.getCircle(book.circleId)?.name || "サークル未設定" }),
    ]),
  ])));
}

export function externalLink(url) {
  const href = safeHttpUrl(url);
  if (!href) return h("span", { class: "muted", text: "X未登録" });
  return h("a", {
    href,
    target: "_blank",
    rel: "noopener noreferrer",
    text: xLabel(href),
  });
}

export function pageHead(title, action) {
  return h("div", { class: "page-head" }, [
    h("h1", { text: title }),
    action || null,
  ]);
}

export function openLightbox(url, alt) {
  if (!url) return;
  const root = document.getElementById("modal-root");
  const dialog = h("div", { class: "modal", role: "dialog", "aria-modal": "true" }, [
    h("img", { class: "lightbox", src: url, alt: alt || "本の写真" }),
  ]);
  function close() {
    document.removeEventListener("keydown", onKey);
    dialog.remove();
    document.body.classList.remove("modal-open");
  }
  function onKey(event) {
    if (event.key === "Escape") close();
  }
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });
  document.addEventListener("keydown", onKey);
  document.body.classList.add("modal-open");
  root.append(dialog);
}

export function photoFrame(photoId, alt) {
  return photoGallery(photoId ? [photoId] : [], alt);
}

export function photoGallery(photoIds, alt) {
  const ids = [...(Array.isArray(photoIds) ? photoIds : [])].filter(Boolean);
  const group = h("div", { class: "detail-photos" });
  if (!ids.length) {
    group.append(h("p", { class: "muted", text: "写真なし" }));
    return group;
  }
  ids.forEach((photoId, index) => {
    const frame = h("figure", { class: "detail-photo" });
    if (ids.length > 1) {
      frame.append(h("figcaption", { class: "help", text: index === 0 ? "表紙" : `おまけ${index}` }));
    }
    const button = h("button", {
      type: "button",
      class: "photo-button",
      "aria-label": index === 0 ? "表紙を大きく表示" : `おまけ${index}を大きく表示`,
    });
    const image = h("img", { alt: alt || "本の写真" });
    button.append(image);
    frame.append(button);
    group.append(frame);
    store.photoUrl(photoId).then((url) => {
      if (!frame.isConnected) return;
      if (!url) {
        button.replaceWith(h("p", { class: "muted", text: "写真なし" }));
        return;
      }
      image.src = url;
      markWide(image, button);
      button.addEventListener("click", () => openLightbox(url, image.alt));
    });
  });
  return group;
}
