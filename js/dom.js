export function h(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (key === "class") node.className = value || "";
    else if (key === "text") node.textContent = value == null ? "" : String(value);
    else if (key === "value") node.value = value == null ? "" : String(value);
    else if (key === "checked") node.checked = Boolean(value);
    else if (key === "disabled") node.disabled = Boolean(value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value == null || value === false) continue;
    else if (value === true) node.setAttribute(key, "");
    else node.setAttribute(key, String(value));
  }
  for (const child of [children].flat(2)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

let toastTimer = 0;

export function toast(message) {
  const node = document.getElementById("toast");
  if (!node) return;
  node.textContent = message;
  node.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node.classList.remove("show"), 3400);
}

export function ask(message, confirmLabel = "削除") {
  return new Promise((resolve) => {
    const root = document.getElementById("modal-root");
    let settled = false;
    const dialog = h("div", { class: "modal", role: "dialog", "aria-modal": "true" });
    const panel = h("div", { class: "dialog" }, [
      h("p", { class: "dialog-message", text: message }),
      h("div", { class: "dialog-actions" }, [
        h("button", { type: "button", class: "btn secondary", id: "ask-cancel", text: "キャンセル" }),
        h("button", { type: "button", class: "btn danger-solid", text: confirmLabel }),
      ]),
    ]);
    dialog.append(panel);
    function close(value) {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKey);
      dialog.remove();
      document.body.classList.remove("modal-open");
      resolve(value);
    }
    function onKey(event) {
      if (event.key === "Escape") close(false);
    }
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close(false);
    });
    panel.querySelector(".secondary").addEventListener("click", () => close(false));
    panel.querySelector(".danger-solid").addEventListener("click", () => close(true));
    document.addEventListener("keydown", onKey);
    document.body.classList.add("modal-open");
    root.append(dialog);
    panel.querySelector(".secondary").focus();
  });
}

export function askPhrase(message) {
  return new Promise((resolve) => {
    const root = document.getElementById("modal-root");
    let settled = false;
    const input = h("input", { type: "text", autocomplete: "off", placeholder: "削除" });
    const ok = h("button", { type: "button", class: "btn danger-solid", disabled: true, text: "すべて削除" });
    const dialog = h("div", { class: "modal", role: "dialog", "aria-modal": "true" }, [
      h("div", { class: "dialog" }, [
        h("p", { class: "dialog-message", text: message }),
        input,
        h("div", { class: "dialog-actions" }, [
          h("button", { type: "button", class: "btn secondary", text: "キャンセル" }),
          ok,
        ]),
      ]),
    ]);
    function close(value) {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKey);
      dialog.remove();
      document.body.classList.remove("modal-open");
      resolve(value);
    }
    function onKey(event) {
      if (event.key === "Escape") close(false);
    }
    input.addEventListener("input", () => {
      ok.disabled = input.value !== "削除";
    });
    dialog.querySelector(".secondary").addEventListener("click", () => close(false));
    ok.addEventListener("click", () => close(true));
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close(false);
    });
    document.addEventListener("keydown", onKey);
    document.body.classList.add("modal-open");
    root.append(dialog);
    input.focus();
  });
}
