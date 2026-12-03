import { mountAuthorDetail, mountAuthorForm, mountAuthorList } from "./authors.js";
import { mountBookDetail, mountBookForm, mountBookList } from "./books.js";
import { mountCircleDetail, mountCircleForm, mountCircleList } from "./circles.js";
import { h, toast } from "./dom.js";
import { isDirty, navigate, route, startRouter } from "./router.js";
import { mountSettings } from "./settings.js";
import { store } from "./store.js";
import { consumeRedirectHash, startRedirectLogin, syncAll } from "./sync.js";
import { formatWhen } from "./util.js";

let unmount = () => {};
let syncing = false;

function offlineBanner() {
  const when = formatWhen(store.settings.lastOnlineAt);
  const text = when
    ? `オフラインです。この端末に保存したデータを表示しています。最後にオンラインだったのは ${when} です。`
    : "オフラインです。この端末に保存したデータを表示しています。";
  return h("p", { class: "offline-banner", text });
}

function updateChrome() {
  const badge = document.getElementById("net-badge");
  const eventLabel = document.getElementById("event-label");
  if (!badge) return;
  eventLabel.textContent = store.selectedEvent();
  if (!navigator.onLine) {
    badge.textContent = "オフライン";
    badge.dataset.state = "offline";
  } else if (syncing) {
    badge.textContent = "同期中";
    badge.dataset.state = "sync";
  } else if (store.settings.lastSyncError) {
    badge.textContent = "同期エラー";
    badge.dataset.state = "error";
  } else if (store.settings.lastSyncAt) {
    badge.textContent = `同期 ${formatWhen(store.settings.lastSyncAt)}`;
    badge.dataset.state = "ok";
  } else {
    badge.textContent = store.settings.clientId ? "未同期" : "この端末のみ";
    badge.dataset.state = "local";
  }
  const { parts } = route();
  const current = ["books", "circles", "authors", "settings"].includes(parts[0]) ? parts[0] || "books" : "books";
  for (const link of document.querySelectorAll("[data-nav]")) {
    if (link.dataset.nav === current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const theme = document.querySelector('meta[name="theme-color"]');
  if (theme) {
    theme.content = window.matchMedia("(prefers-color-scheme: dark)").matches ? "#141210" : "#f3efe6";
  }
}

function showSyncOverlay(text) {
  let overlay = document.getElementById("sync-overlay");
  if (!overlay) {
    overlay = h("div", { id: "sync-overlay", class: "modal" }, [
      h("div", { class: "dialog" }, [
        h("p", { id: "sync-text", text }),
      ]),
    ]);
    document.getElementById("modal-root").append(overlay);
    document.body.classList.add("modal-open");
  } else {
    const node = document.getElementById("sync-text");
    if (node) node.textContent = text;
  }
}

function hideSyncOverlay() {
  document.getElementById("sync-overlay")?.remove();
  if (!document.querySelector(".modal")) document.body.classList.remove("modal-open");
}

export function render() {
  unmount();
  unmount = () => {};
  const view = document.getElementById("view");
  view.replaceChildren();
  if (!navigator.onLine) view.append(offlineBanner());
  const { parts } = route();
  const [section = "books", id, action] = parts;
  try {
    if (section === "circles" && id === "new") unmount = mountCircleForm(view) || (() => {});
    else if (section === "circles" && id && action === "edit") unmount = mountCircleForm(view, id) || (() => {});
    else if (section === "circles" && id) unmount = mountCircleDetail(view, id) || (() => {});
    else if (section === "circles") unmount = mountCircleList(view) || (() => {});
    else if (section === "authors" && id === "new") unmount = mountAuthorForm(view) || (() => {});
    else if (section === "authors" && id && action === "edit") unmount = mountAuthorForm(view, id) || (() => {});
    else if (section === "authors" && id) unmount = mountAuthorDetail(view, id) || (() => {});
    else if (section === "authors") unmount = mountAuthorList(view) || (() => {});
    else if (section === "settings") unmount = mountSettings(view) || (() => {});
    else if (section === "books" && id === "new") unmount = mountBookForm(view) || (() => {});
    else if (section === "books" && id && action === "edit") unmount = mountBookForm(view, id) || (() => {});
    else if (section === "books" && id) unmount = mountBookDetail(view, id) || (() => {});
    else if (section === "books") unmount = mountBookList(view) || (() => {});
    else {
      view.append(h("h1", { text: "ページがありません" }), h("a", { href: "#/books", text: "本の一覧へ" }));
    }
  } catch (error) {
    console.error(error);
    view.append(
      h("h1", { text: "画面を表示できませんでした" }),
      h("pre", { class: "error-block", text: String(error?.stack || error) }),
    );
  }
  updateChrome();
  window.scrollTo(0, 0);
}

function beginRedirectSync() {
  if (syncing) return;
  if (!navigator.onLine) {
    toast("オフラインです。接続すると同期できます");
    return;
  }
  if (isDirty()) {
    toast("編集中は同期できません。一度保存してください");
    return;
  }
  const clientId = store.settings.clientId.trim();
  if (!clientId) {
    toast("設定でGoogleクライアントIDを入力してください");
    navigate("#/settings");
    return;
  }
  try {
    startRedirectLogin(clientId);
  } catch (error) {
    toast(error.message || "同期を始められませんでした");
  }
}

async function startSync(token) {
  if (syncing) return;
  if (!navigator.onLine) {
    toast("オフラインです。接続すると同期できます");
    return;
  }
  if (isDirty()) {
    toast("編集中は同期できません。一度保存してください");
    return;
  }
  const clientId = store.settings.clientId.trim();
  if (!token) {
    beginRedirectSync();
    return;
  }
  syncing = true;
  const button = document.getElementById("sync-button");
  if (button) button.disabled = true;
  showSyncOverlay("Googleに接続しています");
  updateChrome();
  try {
    await syncAll({
      clientId,
      token,
      onProgress: (text) => showSyncOverlay(text),
    });
    toast("同期しました");
    render();
  } catch (error) {
    await store.updateSettings({ lastSyncError: error.message || "同期に失敗しました" });
    toast(error.message || "同期に失敗しました");
    updateChrome();
  } finally {
    syncing = false;
    if (button) button.disabled = false;
    hideSyncOverlay();
    updateChrome();
  }
}

function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  const url = new URL("sw.js", document.baseURI);
  navigator.serviceWorker.register(url).catch(() => {});
}

function showFileWarning() {
  document.getElementById("view").append(
    h("h1", { text: "この開き方では使えません" }),
    h("p", { text: "ファイルを直接開くと、保存もオフラインも使えません。フォルダを配信してから開いてください。" }),
    h("p", { class: "help", text: "例: このフォルダで python -m http.server 8080 を実行し、ブラウザで http://localhost:8080 を開きます。公開するときは GitHub Pages に置けます。" }),
  );
}

async function main() {
  if (location.protocol === "file:") {
    showFileWarning();
    return;
  }
  let redirectToken = null;
  let redirectError = null;
  try {
    redirectToken = consumeRedirectHash();
  } catch (error) {
    redirectError = error;
  }
  try {
    await store.init();
  } catch (error) {
    document.getElementById("view").append(
      h("h1", { text: "データを開けませんでした" }),
      h("p", { text: error.message || "このブラウザの保存機能を確認してください。プライベート閲覧では残らないことがあります。" }),
    );
    return;
  }
  store.subscribe(() => updateChrome());
  if (navigator.onLine) await store.touchOnline();
  document.getElementById("sync-button").addEventListener("click", () => beginRedirectSync());
  document.addEventListener("app-render", () => render());
  window.addEventListener("online", async () => {
    await store.touchOnline();
    updateChrome();
    const banner = document.querySelector(".offline-banner");
    banner?.remove();
  });
  window.addEventListener("offline", () => {
    updateChrome();
    const view = document.getElementById("view");
    if (view && !view.querySelector(".offline-banner")) view.prepend(offlineBanner());
  });
  startRouter(render);
  registerSW();
  if (redirectError) toast(redirectError.message);
  if (redirectToken) startSync(redirectToken);
}

await main();
