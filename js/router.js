let dirty = false;
let onChange = () => {};
let revert = false;
let lastHash = "#/books";

export function setDirty(value) {
  dirty = Boolean(value);
}

export function isDirty() {
  return dirty;
}

export function route() {
  const raw = (location.hash || "#/books").replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  return {
    parts: path.split("/").filter(Boolean),
    params: new URLSearchParams(query),
  };
}

export function navigate(hash) {
  const next = hash.startsWith("#") ? hash : `#${hash}`;
  if ((location.hash || "#/books") === next) {
    onChange();
    return;
  }
  location.hash = next;
}

export function startRouter(fn) {
  onChange = fn;
  if (!location.hash || location.hash === "#") {
    history.replaceState(null, "", `${location.pathname}${location.search}#/books`);
  }
  lastHash = location.hash || "#/books";
  window.addEventListener("hashchange", () => {
    if (revert) {
      revert = false;
      return;
    }
    if (dirty) {
      const ok = window.confirm("保存していない入力があります。この画面を離れますか？");
      if (!ok) {
        revert = true;
        location.hash = lastHash;
        return;
      }
      dirty = false;
    }
    lastHash = location.hash || "#/books";
    fn();
  });
  window.addEventListener("beforeunload", (event) => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = "";
  });
  fn();
}
