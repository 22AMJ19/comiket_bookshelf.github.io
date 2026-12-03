import { h } from "./dom.js";
import { store } from "./store.js";
import { safeHttpUrl, xLabel } from "./util.js";

export function field(label, control, help) {
  return h("label", { class: "field" }, [
    h("span", { text: label }),
    control,
    help ? h("small", { class: "help", text: help }) : null,
  ]);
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
    if (url) image.src = url;
    else node.classList.add("is-empty");
  });
  return node;
}

export function bookGrid(items, emptyText) {
  if (!items.length) return h("p", { class: "empty", text: emptyText || "関連する本はまだありません" });
  return h("ul", { class: "book-grid" }, items.map((book) => h("li", {}, [
    h("a", { class: "book-card", href: `#/books/${book.id}` }, [
      coverNode(book.photoId, book.title),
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
  const frame = h("div", { class: "detail-photo" });
  if (!photoId) {
    frame.append(h("p", { class: "muted", text: "表紙なし" }));
    return frame;
  }
  store.photoUrl(photoId).then((url) => {
    if (!frame.isConnected) return;
    frame.replaceChildren();
    if (!url) {
      frame.append(h("p", { class: "muted", text: "表紙なし" }));
      return;
    }
    const image = h("img", { src: url, alt: alt || "本の写真" });
    frame.append(h("button", {
      type: "button",
      class: "photo-button",
      "aria-label": "写真を大きく表示",
      onclick: () => openLightbox(url, alt),
    }, [image]));
  });
  return frame;
}
