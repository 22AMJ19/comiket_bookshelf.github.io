export function now() {
  return new Date().toISOString();
}

export function uid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = (Math.random() * 16) | 0;
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function formatWhen(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function xLabel(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const handle = parsed.pathname.split("/").filter(Boolean)[0];
    if (handle && (host === "x.com" || host === "twitter.com")) return `@${handle}`;
  } catch {
    // 表示用の短縮に失敗したURLは、そのまま出す。
  }
  return url;
}

// 空欄は許可。@名前 と x.com/名前 は https のURLに揃える。
export function normalizeUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^@[A-Za-z0-9_]{1,15}$/.test(raw)) return `https://x.com/${raw.slice(1)}`;
  const withProtocol = /^https?:\/\//i.test(raw)
    ? raw
    : /^(www\.)?(x\.com|twitter\.com)\//i.test(raw)
      ? `https://${raw.replace(/^www\./i, "")}`
      : "";
  if (!withProtocol) return { error: "XのURLは https://x.com/… の形で入力してください" };
  let parsed;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return { error: "URLの形を確認してください" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { error: "URLの形を確認してください" };
  }
  return parsed.toString();
}

export function safeHttpUrl(value) {
  const normalized = normalizeUrl(value);
  if (!normalized || typeof normalized !== "string") return "";
  return normalized;
}

export function compareJa(a, b) {
  return String(a || "").localeCompare(String(b || ""), "ja");
}

// 空の検索はすべて一致。文字は先頭だけを見る（AA なら AAA、AAB）。
export function matchesPrefix(name, query) {
  const needle = String(query || "").trim().toLocaleLowerCase("ja");
  if (!needle) return true;
  return String(name || "").toLocaleLowerCase("ja").startsWith(needle);
}

function nameKey(value) {
  return String(value || "").trim().toLocaleLowerCase("ja");
}

// 表示名と同じもの、空欄、重複は除く。並びは入力した順。
export function normalizeAliases(values, primary = "") {
  const seen = new Set();
  const primaryKey = nameKey(primary);
  if (primaryKey) seen.add(primaryKey);
  const out = [];
  for (const value of values || []) {
    const name = String(value || "").trim().slice(0, 120);
    const key = nameKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

export function circleNames(circle) {
  const name = String(circle?.name || "").trim();
  return [name, ...normalizeAliases(circle?.aliases, name)].filter(Boolean);
}

export function circleMatchesPrefix(circle, query) {
  return circleNames(circle).some((name) => matchesPrefix(name, query));
}

export function circleHasName(circle, text) {
  const key = nameKey(text);
  if (!key) return false;
  return circleNames(circle).some((name) => nameKey(name) === key);
}
