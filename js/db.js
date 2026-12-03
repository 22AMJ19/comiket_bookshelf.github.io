const DB_NAME = "comike-shelf";
const DB_VERSION = 1;

let opening = null;

export function openDB() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("このブラウザではデータを保存できません"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
      for (const name of ["circles", "authors", "books", "photos"]) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = null;
      reject(request.error || new Error("データを開けませんでした"));
    };
    request.onblocked = () => {
      opening = null;
      reject(new Error("別のタブがデータを開いたままです。閉じてからやり直してください"));
    };
  });
  return opening;
}

function requestDone(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("読み書きに失敗しました"));
  });
}

export function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error("保存を中断しました"));
    tx.onerror = () => reject(tx.error || new Error("保存に失敗しました"));
  });
}

export async function getAll(storeName) {
  const db = await openDB();
  const tx = db.transaction(storeName, "readonly");
  const rows = await requestDone(tx.objectStore(storeName).getAll());
  await transactionDone(tx);
  return rows || [];
}

export async function getOne(storeName, id) {
  const db = await openDB();
  const tx = db.transaction(storeName, "readonly");
  const row = await requestDone(tx.objectStore(storeName).get(id));
  await transactionDone(tx);
  return row || null;
}

export async function metaGet(key) {
  const db = await openDB();
  const tx = db.transaction("meta", "readonly");
  const value = await requestDone(tx.objectStore("meta").get(key));
  await transactionDone(tx);
  return value;
}

export async function metaSet(key, value) {
  const db = await openDB();
  const tx = db.transaction("meta", "readwrite");
  tx.objectStore("meta").put(value, key);
  await transactionDone(tx);
}
