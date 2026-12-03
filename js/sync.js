import { emptyLibrary, isLibrary, mergeLibraries } from "./merge.js";
import { store } from "./store.js";
import { now, uid } from "./util.js";

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const REDIRECT_KEY = "comike-shelf-oauth";

const REDIRECT_ERRORS = {
  redirect_uri_mismatch: "リダイレクトURIが一致しません。設定画面のURIを、Googleの認証情報にそのまま追加してください",
  access_denied: "ログインがキャンセルされました",
  unsupported_response_type: "この画面でのログインは使えません。ポップアップで同期してください",
};

let cachedToken = null;

export function pageOrigin() {
  return location.origin;
}

export function redirectUri() {
  return `${location.origin}${location.pathname}`;
}

export function consumeRedirectHash() {
  const hash = location.hash.startsWith("#") ? location.hash.slice(1) : "";
  if (!hash.includes("access_token=") && !hash.includes("error=")) return null;
  const params = new URLSearchParams(hash);
  let saved = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(REDIRECT_KEY) || "null");
  } catch {
    saved = null;
  }
  sessionStorage.removeItem(REDIRECT_KEY);
  const returnHash = saved?.hash || "#/settings";
  history.replaceState(null, "", `${location.pathname}${location.search}${returnHash}`);
  if (saved?.state && params.get("state") && params.get("state") !== saved.state) {
    throw new Error("ログインの戻り値が一致しません。もう一度同期してください");
  }
  if (params.get("error")) {
    const code = params.get("error");
    throw new Error(REDIRECT_ERRORS[code] || params.get("error_description") || "ログインに失敗しました");
  }
  const token = params.get("access_token");
  if (!token) return null;
  cachedToken = {
    clientId: saved?.clientId || "",
    token,
    exp: Date.now() + Number(params.get("expires_in") || 3600) * 1000,
  };
  return token;
}

export function startRedirectLogin(clientId) {
  assertClientId(clientId);
  const state = uid();
  sessionStorage.setItem(REDIRECT_KEY, JSON.stringify({
    state,
    clientId,
    hash: location.hash || "#/settings",
  }));
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("response_type", "token");
  url.searchParams.set("scope", SCOPE);
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "select_account");
  location.assign(url.toString());
}

function assertClientId(clientId) {
  if (!String(clientId || "").trim().endsWith(".apps.googleusercontent.com")) {
    throw new Error("クライアントIDの形を確認してください。末尾は .apps.googleusercontent.com です");
  }
}

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Googleのログイン画面を読み込めませんでした。通信と、広告を消す拡張機能を確認してください"));
    document.head.appendChild(script);
  });
}

function requestToken(clientId, prompt) {
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (response) => {
        if (!response || response.error) {
          reject(new Error(response?.error || "ログインがキャンセルされました"));
          return;
        }
        const granted = window.google.accounts.oauth2.hasGrantedAllScopes(response, SCOPE);
        if (!granted) {
          reject(new Error("Google Driveのファイルへのアクセスが許可されませんでした"));
          return;
        }
        cachedToken = {
          clientId,
          token: response.access_token,
          exp: Date.now() + Number(response.expires_in || 3600) * 1000,
        };
        resolve(response.access_token);
      },
      error_callback: (error) => {
        if (error?.type === "popup_failed_to_open") {
          reject(new Error("ログイン画面を開けませんでした。スマホでは「この画面で同期」を使い、設定に出ているリダイレクトURIを追加してください"));
          return;
        }
        if (error?.type === "popup_closed") {
          reject(new Error("ログイン画面が閉じられました"));
          return;
        }
        reject(new Error("ログインに失敗しました"));
      },
    });
    client.requestAccessToken({ prompt });
  });
}

async function popupToken(clientId) {
  assertClientId(clientId);
  if (cachedToken && cachedToken.clientId === clientId && cachedToken.exp > Date.now() + 60_000) {
    return cachedToken.token;
  }
  await loadGis();
  try {
    return await requestToken(clientId, "");
  } catch (error) {
    if (!/interaction_required|consent_required|login_required/.test(error.message || "")) throw error;
    return requestToken(clientId, "consent");
  }
}

function authHeaders(token, extra = {}) {
  return { Authorization: `Bearer ${token}`, ...extra };
}

async function driveFetch(url, options) {
  try {
    return await fetch(url, options);
  } catch {
    throw new Error("Google Driveに接続できませんでした");
  }
}

async function readError(response) {
  let detail = "";
  try {
    const body = await response.json();
    detail = body.error?.message || "";
  } catch {
    detail = "";
  }
  if (response.status === 401) return new Error("Googleのログインが切れました。もう一度同期してください");
  if (response.status === 403) {
    return new Error(detail || "Google Driveへのアクセスが拒否されました。Drive APIが有効か、テストユーザーに自分のアカウントがあるかを確認してください");
  }
  if (response.status === 404) return Object.assign(new Error("ファイルが見つかりません"), { status: 404 });
  return new Error(detail || `Google Driveとの通信に失敗しました（${response.status}）`);
}

async function listFiles(token, query) {
  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.searchParams.set("q", query);
  url.searchParams.set("fields", "files(id,name,trashed)");
  url.searchParams.set("spaces", "drive");
  url.searchParams.set("pageSize", "10");
  const response = await driveFetch(url, { headers: authHeaders(token) });
  if (!response.ok) throw await readError(response);
  const body = await response.json();
  return body.files || [];
}

async function ensureFolder(token, folderId) {
  if (folderId) {
    const response = await driveFetch(`https://www.googleapis.com/drive/v3/files/${folderId}?fields=id,trashed`, {
      headers: authHeaders(token),
    });
    if (response.ok) {
      const body = await response.json();
      if (!body.trashed) return body.id;
    }
  }
  const found = await listFiles(
    token,
    "appProperties has { key='kind' and value='root' } and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
  );
  if (found[0]) return found[0].id;
  const response = await driveFetch("https://www.googleapis.com/drive/v3/files", {
    method: "POST",
    headers: authHeaders(token, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      name: "コミケ本棚",
      mimeType: "application/vnd.google-apps.folder",
      appProperties: { app: "comike-shelf", kind: "root" },
    }),
  });
  if (!response.ok) throw await readError(response);
  const created = await response.json();
  return created.id;
}

async function findLibrary(token, folderId, libraryFileId) {
  if (libraryFileId) {
    const response = await driveFetch(`https://www.googleapis.com/drive/v3/files/${libraryFileId}?fields=id,trashed`, {
      headers: authHeaders(token),
    });
    if (response.ok) {
      const body = await response.json();
      if (!body.trashed) return body.id;
    }
  }
  const found = await listFiles(
    token,
    `'${folderId}' in parents and appProperties has { key='kind' and value='library' } and trashed = false`,
  );
  return found[0]?.id || null;
}

async function downloadJson(token, fileId) {
  const response = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: authHeaders(token),
  });
  if (!response.ok) throw await readError(response);
  const data = await response.json();
  if (data?.schema && data.schema !== 1) throw new Error("クラウドの目録が新しい形式です。アプリを更新してください");
  if (!isLibrary(data)) throw new Error("クラウドの目録を読めませんでした");
  return data;
}

async function uploadMultipart(token, { fileId, metadata, body, contentType }) {
  const boundary = `comike${uid().replace(/-/g, "")}`;
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`;
  const mid = `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`;
  const tail = `\r\n--${boundary}--`;
  const payload = new Blob([head, mid, body, tail]);
  const url = fileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart&fields=id`
    : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id";
  const response = await driveFetch(url, {
    method: fileId ? "PATCH" : "POST",
    headers: authHeaders(token, { "Content-Type": `multipart/related; boundary=${boundary}` }),
    body: payload,
  });
  if (!response.ok) throw await readError(response);
  return response.json();
}

async function downloadMedia(token, fileId) {
  const response = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: authHeaders(token),
  });
  if (!response.ok) throw await readError(response);
  return response.blob();
}

async function findPhotoFile(token, photoId) {
  const found = await listFiles(
    token,
    `appProperties has { key='photoId' and value='${photoId}' } and trashed = false`,
  );
  return found[0]?.id || null;
}

async function deleteFile(token, fileId) {
  const response = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (response.status === 404 || response.status === 204) return;
  if (!response.ok) throw await readError(response);
}

export async function syncAll({ clientId, token, onProgress }) {
  if (!navigator.onLine) throw new Error("オフラインです。接続すると同期できます");
  onProgress?.("Googleに接続しています");
  const access = token || await popupToken(clientId);
  onProgress?.("Driveのフォルダを確認しています");
  const folderId = await ensureFolder(access, store.settings.folderId);
  const libraryFileId = await findLibrary(access, folderId, store.settings.libraryFileId);
  let remote = emptyLibrary();
  if (libraryFileId) {
    onProgress?.("クラウドのデータを受け取っています");
    remote = await downloadJson(access, libraryFileId);
  }
  let merged = mergeLibraries(store.syncSnapshot(), remote);
  let index = 0;
  for (const photo of merged.downloadPhotos) {
    index += 1;
    onProgress?.(`写真を受け取っています（${index}/${merged.downloadPhotos.length}）`);
    try {
      const blob = await downloadMedia(access, photo.driveFileId);
      await store.writePhotoBlob(photo, blob);
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  index = 0;
  for (const photo of merged.uploadPhotos) {
    index += 1;
    onProgress?.(`写真を送っています（${index}/${merged.uploadPhotos.length}）`);
    const blob = await store.readPhotoBlob(photo.id);
    if (!blob) continue;
    let fileId = photo.driveFileId || await findPhotoFile(access, photo.id);
    const uploaded = await uploadMultipart(access, {
      fileId,
      metadata: {
        name: `${photo.id}.jpg`,
        mimeType: "image/jpeg",
        appProperties: { app: "comike-shelf", photoId: photo.id },
        ...(fileId ? {} : { parents: [folderId] }),
      },
      body: blob,
      contentType: "image/jpeg",
    });
    fileId = uploaded.id || fileId;
    await store.notePhotoDriveId(photo.id, fileId);
  }
  for (const tomb of merged.tombstones) {
    if (tomb.type === "photos" && tomb.driveFileId) {
      try {
        await deleteFile(access, tomb.driveFileId);
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }
  }
  merged = mergeLibraries(store.syncSnapshot(), remote);
  const library = {
    schema: 1,
    app: "comike-shelf",
    updatedAt: now(),
    circles: merged.circles,
    authors: merged.authors,
    books: merged.books,
    photos: merged.photos,
    tombstones: merged.tombstones,
    prefs: merged.prefs,
  };
  onProgress?.("目録を更新しています");
  const saved = await uploadMultipart(access, {
    fileId: libraryFileId,
    metadata: {
      name: "library.json",
      mimeType: "application/json",
      appProperties: { app: "comike-shelf", kind: "library" },
      ...(libraryFileId ? {} : { parents: [folderId] }),
    },
    body: JSON.stringify(library),
    contentType: "application/json",
  });
  await store.commitSync(library, {
    folderId,
    libraryFileId: saved.id || libraryFileId,
    lastSyncAt: now(),
  });
}
