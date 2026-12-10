import { getAll, getOne, metaGet, metaSet, openDB, transactionDone } from "./db.js";
import { canonicalEvent, chosenEvent, DEFAULT_EVENT, listEvents, normalizeKnown } from "./events.js";
import { emptyLibrary, isLibrary, mergeLibraries, photoIdsOf } from "./merge.js";
import { emptySpace, HALLS } from "./space.js";
import { normalizeAliases, normalizeUrl, now, uid } from "./util.js";

const listeners = new Set();
const urls = new Map();

let circles = [];
let authors = [];
let books = [];
let photos = [];
let tombstones = [];
let settings = defaultSettings();

function defaultSettings() {
  return {
    clientId: "",
    folderId: null,
    libraryFileId: null,
    lastSyncAt: null,
    lastSyncError: "",
    lastOnlineAt: null,
    eventName: "",
    eventNameUpdatedAt: "",
    knownEvents: [],
  };
}

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function asList(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeSpace(space) {
  const base = emptySpace();
  if (!space || space.status === "unset" || !space.status) {
    return { ...base, source: space?.source || "" };
  }
  if (space.status === "absent") {
    return { ...base, status: "absent", source: space.source || "不参加" };
  }
  const day = [1, 2, 3, 4].includes(Number(space.day)) ? Number(space.day) : null;
  const hall = HALLS.includes(space.hall) ? space.hall : null;
  const table = ["a", "b", "ab"].includes(space.table) ? space.table : null;
  const block = storedText(space.block);
  const number = storedText(space.number);
  if (!day && !hall && !block && !number && !table) return { ...base, source: space.source || "" };
  return {
    status: "set",
    day,
    hall,
    block,
    number,
    table,
    source: space.source || "",
  };
}

function byUpdatedDesc(a, b) {
  return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
}

function storedText(value) {
  const text = String(value ?? "").trim();
  if (!text || text.toLowerCase() === "null") return null;
  return text;
}

function storedComment(value) {
  return storedText(value) || "";
}

function normalizeEventSlot(value) {
  const comment = storedComment(value?.comment);
  const single = normalizeSpace(value?.space);
  const fromList = Array.isArray(value?.spaces)
    ? value.spaces.map(normalizeSpace).filter((space) => space.status === "set").slice(0, 2)
    : null;
  const spaces = fromList || (single.status === "set" ? [single] : []);
  let space = spaces[0] || { ...emptySpace(), source: single.source || "" };
  if (!spaces.length && single.status === "absent") space = single;
  return {
    comment,
    space,
    spaces,
    updatedAt: value?.updatedAt || "",
  };
}

function cloneEvents(events) {
  const out = {};
  if (!events || typeof events !== "object") return out;
  for (const [key, value] of Object.entries(events)) {
    const name = canonicalEvent(key);
    if (!name || !value || typeof value !== "object") continue;
    const slot = normalizeEventSlot(value);
    const previous = out[name];
    if (!previous || String(slot.updatedAt) >= String(previous.updatedAt)) out[name] = slot;
  }
  return out;
}

function legacyPlacement(circle) {
  const space = normalizeSpace(circle.space);
  const comment = storedComment(circle.comment);
  if (space.status === "unset" && !comment) return null;
  return {
    comment,
    space,
    updatedAt: circle.updatedAt || now(),
  };
}

function normalizeCircle(circle) {
  const events = cloneEvents(circle.events);
  if (!Object.keys(events).length) {
    const legacy = legacyPlacement(circle);
    if (legacy) events[DEFAULT_EVENT] = legacy;
  }
  const name = circle.name || "";
  return {
    id: circle.id,
    name,
    aliases: normalizeAliases(circle.aliases, name),
    authorIds: Array.isArray(circle.authorIds) ? circle.authorIds : [],
    events,
    comment: "",
    space: emptySpace(),
    createdAt: circle.createdAt || circle.updatedAt || now(),
    updatedAt: circle.updatedAt || now(),
  };
}

function selectedEvent() {
  return chosenEvent(settings, circles);
}

function eventNames() {
  return listEvents({ circles, knownEvents: settings.knownEvents });
}

function projectCircle(circle, name = selectedEvent()) {
  const slot = circle.events?.[name];
  circle.comment = slot?.comment || "";
  circle.space = slot ? normalizeSpace(slot.space) : emptySpace();
  circle.spaces = slot?.spaces?.map(normalizeSpace).filter((space) => space.status === "set").slice(0, 2) || [];
  return circle;
}

function projectAll() {
  const name = selectedEvent();
  for (const circle of circles) projectCircle(circle, name);
}

function materializeCircles(rows, prefsSettings = settings) {
  const next = asList(rows).map(normalizeCircle);
  const name = chosenEvent(prefsSettings, next);
  for (const circle of next) projectCircle(circle, name);
  return next;
}

function prefsOf(source = settings) {
  return {
    eventName: selectedEvent(),
    updatedAt: source.eventNameUpdatedAt || "",
    knownEvents: normalizeKnown(source.knownEvents),
  };
}

function applyPrefs(base, prefs) {
  const hasName = prefs && Object.prototype.hasOwnProperty.call(prefs, "eventName");
  const hasKnown = prefs && Object.prototype.hasOwnProperty.call(prefs, "knownEvents");
  return {
    ...base,
    eventName: hasName ? (canonicalEvent(prefs.eventName) || "") : (canonicalEvent(base.eventName) || ""),
    eventNameUpdatedAt: prefs?.updatedAt || base.eventNameUpdatedAt || "",
    knownEvents: hasKnown ? normalizeKnown(prefs.knownEvents) : normalizeKnown(base.knownEvents),
  };
}

function dropUrl(id) {
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
}

async function writeCore(next, photoOps = {}) {
  const db = await openDB();
  const tx = db.transaction(["circles", "authors", "books", "photos", "meta"], "readwrite");
  const circleStore = tx.objectStore("circles");
  const authorStore = tx.objectStore("authors");
  const bookStore = tx.objectStore("books");
  const photoStore = tx.objectStore("photos");
  circleStore.clear();
  authorStore.clear();
  bookStore.clear();
  for (const item of next.circles) circleStore.put(item);
  for (const item of next.authors) authorStore.put(item);
  for (const item of next.books) bookStore.put(item);
  for (const photo of photoOps.puts || []) photoStore.put(photo);
  for (const id of photoOps.deletes || []) photoStore.delete(id);
  tx.objectStore("meta").put(next.tombstones, "tombstones");
  tx.objectStore("meta").put(next.settings, "settings");
  await transactionDone(tx);
  circles = next.circles;
  authors = next.authors;
  books = next.books;
  tombstones = next.tombstones;
  settings = next.settings;
  if (next.photos) photos = next.photos;
  for (const id of photoOps.deletes || []) dropUrl(id);
  for (const photo of photoOps.puts || []) dropUrl(photo.id);
  notify();
}

function knownAuthorIds(ids) {
  const have = new Set(authors.map((author) => author.id));
  return [...new Set((ids || []).filter((id) => have.has(id)))];
}

function rememberBook(book) {
  const photoIds = photoIdsOf(book);
  return {
    ...book,
    id: book.id,
    title: book.title || "",
    circleId: book.circleId || null,
    authorIds: Array.isArray(book.authorIds) ? book.authorIds : [],
    photoIds,
    photoId: photoIds[0] || null,
    createdAt: book.createdAt || book.updatedAt || now(),
    updatedAt: book.updatedAt || now(),
  };
}

async function init() {
  const [circleRows, authorRows, bookRows, photoRows, savedSettings, savedTombs] = await Promise.all([
    getAll("circles"),
    getAll("authors"),
    getAll("books"),
    getAll("photos"),
    metaGet("settings"),
    metaGet("tombstones"),
  ]);
  authors = asList(authorRows).map((author) => ({
    id: author.id,
    name: author.name || "",
    xUrl: author.xUrl || "",
    createdAt: author.createdAt || author.updatedAt || now(),
    updatedAt: author.updatedAt || now(),
  }));
  settings = { ...defaultSettings(), ...(savedSettings || {}) };
  settings.eventName = canonicalEvent(settings.eventName) || "";
  settings.knownEvents = normalizeKnown(settings.knownEvents);
  circles = materializeCircles(circleRows);
  books = asList(bookRows).map(rememberBook);
  photos = asList(photoRows).map((photo) => ({
    id: photo.id,
    updatedAt: photo.updatedAt || now(),
    driveFileId: photo.driveFileId || null,
    width: photo.width || null,
    height: photo.height || null,
    hasBlob: Boolean(photo.blob),
  }));
  tombstones = asList(savedTombs);
}

function getCircle(id) {
  return circles.find((circle) => circle.id === id) || null;
}

function getAuthor(id) {
  return authors.find((author) => author.id === id) || null;
}

function getBook(id) {
  return books.find((book) => book.id === id) || null;
}

function booksForCircle(id) {
  return books.filter((book) => book.circleId === id).sort(byUpdatedDesc);
}

function booksForAuthor(id) {
  return books.filter((book) => (book.authorIds || []).includes(id)).sort(byUpdatedDesc);
}

function circlesForAuthor(id) {
  return circles
    .filter((circle) => (circle.authorIds || []).includes(id))
    .sort((a, b) => a.name.localeCompare(b.name, "ja"));
}

function coverForCircle(id) {
  return booksForCircle(id).map((book) => photoIdsOf(book)[0] || null).find(Boolean) || null;
}

function coverForAuthor(id) {
  return booksForAuthor(id).map((book) => photoIdsOf(book)[0] || null).find(Boolean) || null;
}

async function photoUrl(id) {
  if (!id) return null;
  if (urls.has(id)) return urls.get(id);
  const row = await getOne("photos", id);
  if (!row?.blob) {
    urls.set(id, null);
    return null;
  }
  const url = URL.createObjectURL(row.blob);
  urls.set(id, url);
  return url;
}

async function readPhotoBlob(id) {
  const row = await getOne("photos", id);
  return row?.blob || null;
}

function applyMembership(authorId, circleIds, stamp) {
  const want = new Set(circleIds || []);
  return circles.map((circle) => {
    const has = (circle.authorIds || []).includes(authorId);
    const should = want.has(circle.id);
    if (has === should) return circle;
    const authorIds = should
      ? [...circle.authorIds, authorId]
      : circle.authorIds.filter((id) => id !== authorId);
    return { ...circle, authorIds, updatedAt: stamp };
  });
}

async function saveAuthor(input) {
  const name = String(input.name || "").trim();
  if (!name) throw new Error("作者名を入力してください");
  const url = normalizeUrl(input.xUrl);
  if (url && typeof url !== "string") throw new Error(url.error);
  const stamp = now();
  const existing = input.id ? getAuthor(input.id) : null;
  const record = {
    id: existing?.id || uid(),
    name,
    xUrl: url || "",
    createdAt: existing?.createdAt || stamp,
    updatedAt: stamp,
  };
  let nextAuthors = existing
    ? authors.map((author) => (author.id === record.id ? record : author))
    : [...authors, record];
  let nextCircles = circles;
  if (Array.isArray(input.circleIds)) {
    const previous = authors;
    authors = nextAuthors;
    nextCircles = applyMembership(record.id, input.circleIds, stamp);
    authors = previous;
  }
  await writeCore({
    circles: nextCircles,
    authors: nextAuthors,
    books,
    tombstones,
    settings,
  });
  return record;
}

async function saveCircle(input) {
  const name = String(input.name || "").trim();
  if (!name) throw new Error("サークル名を入力してください");
  const stamp = now();
  const existing = input.id ? getCircle(input.id) : null;
  const aliases = normalizeAliases(
    Object.prototype.hasOwnProperty.call(input, "aliases") ? input.aliases : existing?.aliases,
    name,
  );
  const events = cloneEvents(existing?.events);
  if (input.placement) {
    const eventName = canonicalEvent(input.eventName) || selectedEvent();
    events[eventName] = normalizeEventSlot({
      comment: input.comment,
      space: input.space,
      spaces: input.spaces,
      updatedAt: stamp,
    });
  }
  const record = {
    id: existing?.id || uid(),
    name,
    aliases,
    authorIds: knownAuthorIds(input.authorIds),
    events,
    comment: "",
    space: emptySpace(),
    createdAt: existing?.createdAt || stamp,
    updatedAt: stamp,
  };
  projectCircle(record);
  const next = existing
    ? circles.map((circle) => (circle.id === record.id ? record : circle))
    : [...circles, record];
  await writeCore({ circles: next, authors, books, tombstones, settings });
  return record;
}

function bookStillUses(photoId, exceptBookId) {
  return books.some((book) => book.id !== exceptBookId && photoIdsOf(book).includes(photoId));
}

function slotsOf(input, photoFile, existing) {
  if (Array.isArray(input.photos)) return input.photos;
  if (photoFile?.blob) return [{ file: photoFile }];
  if (input.removePhoto) return [];
  const photoId = input.photoId || existing?.photoId || null;
  return photoId ? [{ photoId }] : [];
}

async function saveBook(input, photoFile) {
  const title = String(input.title || "").trim();
  if (!title) throw new Error("タイトルを入力してください");
  const stamp = now();
  const existing = input.id ? getBook(input.id) : null;
  const previousIds = photoIdsOf(existing);
  const puts = [];
  const photoIds = [];
  let nextPhotos = photos.map((photo) => ({ ...photo }));
  for (const slot of slotsOf(input, photoFile, existing)) {
    if (slot?.file?.blob) {
      const created = {
        id: uid(),
        blob: slot.file.blob,
        width: slot.file.width || null,
        height: slot.file.height || null,
        updatedAt: stamp,
        driveFileId: null,
      };
      puts.push(created);
      photoIds.push(created.id);
      nextPhotos.push({
        id: created.id,
        updatedAt: stamp,
        driveFileId: null,
        width: created.width,
        height: created.height,
        hasBlob: true,
      });
    } else if (slot?.photoId && !photoIds.includes(slot.photoId)) {
      photoIds.push(slot.photoId);
    }
  }
  const deletes = [];
  let nextTombs = tombstones.slice();
  for (const id of previousIds) {
    if (photoIds.includes(id) || bookStillUses(id, existing?.id)) continue;
    deletes.push(id);
    nextPhotos = nextPhotos.filter((photo) => photo.id !== id);
    const old = photos.find((photo) => photo.id === id);
    nextTombs.push({ type: "photos", id, deletedAt: stamp, driveFileId: old?.driveFileId || null });
  }
  const circleId = input.circleId && getCircle(input.circleId) ? input.circleId : null;
  const record = rememberBook({
    id: existing?.id || uid(),
    title,
    circleId,
    authorIds: knownAuthorIds(input.authorIds),
    photoIds,
    createdAt: existing?.createdAt || stamp,
    updatedAt: stamp,
  });
  const nextBooks = existing
    ? books.map((book) => (book.id === record.id ? record : book))
    : [...books, record];
  await writeCore(
    { circles, authors, books: nextBooks, tombstones: nextTombs, settings, photos: nextPhotos },
    { puts, deletes },
  );
  return record;
}

async function deleteCircle(id) {
  if (!getCircle(id)) return;
  const stamp = now();
  const nextBooks = books.map((book) => (
    book.circleId === id ? { ...book, circleId: null, updatedAt: stamp } : book
  ));
  await writeCore({
    circles: circles.filter((circle) => circle.id !== id),
    authors,
    books: nextBooks,
    tombstones: [...tombstones, { type: "circles", id, deletedAt: stamp }],
    settings,
  });
}

async function deleteAuthor(id) {
  if (!getAuthor(id)) return;
  const stamp = now();
  const nextCircles = circles.map((circle) => (
    circle.authorIds.includes(id)
      ? { ...circle, authorIds: circle.authorIds.filter((item) => item !== id), updatedAt: stamp }
      : circle
  ));
  const nextBooks = books.map((book) => (
    book.authorIds.includes(id)
      ? { ...book, authorIds: book.authorIds.filter((item) => item !== id), updatedAt: stamp }
      : book
  ));
  await writeCore({
    circles: nextCircles,
    authors: authors.filter((author) => author.id !== id),
    books: nextBooks,
    tombstones: [...tombstones, { type: "authors", id, deletedAt: stamp }],
    settings,
  });
}

async function deleteBook(id) {
  const book = getBook(id);
  if (!book) return;
  const stamp = now();
  const deletes = [];
  let nextPhotos = photos;
  let nextTombs = [...tombstones, { type: "books", id, deletedAt: stamp }];
  for (const photoId of photoIdsOf(book)) {
    if (books.some((item) => item.id !== id && photoIdsOf(item).includes(photoId))) continue;
    deletes.push(photoId);
    const old = photos.find((photo) => photo.id === photoId);
    nextPhotos = nextPhotos.filter((photo) => photo.id !== photoId);
    nextTombs.push({ type: "photos", id: photoId, deletedAt: stamp, driveFileId: old?.driveFileId || null });
  }
  await writeCore(
    {
      circles,
      authors,
      books: books.filter((item) => item.id !== id),
      tombstones: nextTombs,
      settings,
      photos: nextPhotos,
    },
    { deletes },
  );
}

async function updateSettings(partial) {
  const next = { ...settings, ...partial };
  if (Object.prototype.hasOwnProperty.call(partial, "eventName")) {
    const canonical = canonicalEvent(partial.eventName);
    if (canonical !== settings.eventName) next.eventNameUpdatedAt = now();
    next.eventName = canonical;
  }
  next.knownEvents = normalizeKnown(next.knownEvents);
  settings = next;
  await metaSet("settings", settings);
  projectAll();
  notify();
}

async function selectEvent(name) {
  const canonical = canonicalEvent(name);
  if (!canonical) throw new Error("C109 のように、コミケの番号で入力してください");
  await updateSettings({
    eventName: canonical,
    knownEvents: normalizeKnown([...(settings.knownEvents || []), canonical]),
  });
}

async function touchOnline() {
  if (!navigator.onLine) return;
  await updateSettings({ lastOnlineAt: now() });
}

function syncSnapshot() {
  return {
    circles,
    authors,
    books,
    photos: photos.map((photo) => ({ ...photo })),
    tombstones,
    prefs: prefsOf(),
  };
}

async function writePhotoBlob(meta, blob) {
  const record = {
    id: meta.id,
    updatedAt: meta.updatedAt,
    driveFileId: meta.driveFileId || null,
    width: meta.width || null,
    height: meta.height || null,
    blob,
  };
  const db = await openDB();
  const tx = db.transaction("photos", "readwrite");
  tx.objectStore("photos").put(record);
  await transactionDone(tx);
  const next = {
    id: meta.id,
    updatedAt: meta.updatedAt,
    driveFileId: record.driveFileId,
    width: record.width,
    height: record.height,
    hasBlob: true,
  };
  photos = [...photos.filter((photo) => photo.id !== meta.id), next];
  dropUrl(meta.id);
}

async function notePhotoDriveId(id, driveFileId) {
  const row = await getOne("photos", id);
  if (!row) return;
  row.driveFileId = driveFileId;
  const db = await openDB();
  const tx = db.transaction("photos", "readwrite");
  tx.objectStore("photos").put(row);
  await transactionDone(tx);
  const meta = photos.find((photo) => photo.id === id);
  if (meta) meta.driveFileId = driveFileId;
}

async function commitSync(library, drive) {
  const existing = await getAll("photos");
  const blobs = new Map(existing.map((row) => [row.id, row]));
  const nextPhotos = [];
  const puts = [];
  for (const meta of library.photos || []) {
    const prev = blobs.get(meta.id);
    const blob = prev?.blob || null;
    nextPhotos.push({
      id: meta.id,
      updatedAt: meta.updatedAt,
      driveFileId: meta.driveFileId || null,
      width: meta.width || prev?.width || null,
      height: meta.height || prev?.height || null,
      hasBlob: Boolean(blob),
    });
    puts.push({
      id: meta.id,
      updatedAt: meta.updatedAt,
      driveFileId: meta.driveFileId || null,
      width: meta.width || prev?.width || null,
      height: meta.height || prev?.height || null,
      blob,
    });
  }
  const removed = photos.filter((photo) => !nextPhotos.some((item) => item.id === photo.id)).map((photo) => photo.id);
  const nextSettings = {
    ...applyPrefs(settings, library.prefs),
    folderId: drive.folderId,
    libraryFileId: drive.libraryFileId,
    lastSyncAt: drive.lastSyncAt,
    lastSyncError: "",
  };
  const nextCircles = materializeCircles(library.circles, nextSettings);
  const nextBooks = asList(library.books).map(rememberBook);
  const db = await openDB();
  const tx = db.transaction(["circles", "authors", "books", "photos", "meta"], "readwrite");
  for (const name of ["circles", "authors", "books"]) tx.objectStore(name).clear();
  for (const item of nextCircles) tx.objectStore("circles").put(item);
  for (const item of library.authors) tx.objectStore("authors").put(item);
  for (const item of nextBooks) tx.objectStore("books").put(item);
  const photoStore = tx.objectStore("photos");
  photoStore.clear();
  for (const photo of puts) photoStore.put(photo);
  tx.objectStore("meta").put(library.tombstones || [], "tombstones");
  tx.objectStore("meta").put(nextSettings, "settings");
  await transactionDone(tx);
  circles = nextCircles;
  authors = library.authors;
  books = nextBooks;
  photos = nextPhotos;
  tombstones = library.tombstones || [];
  settings = nextSettings;
  for (const id of [...removed, ...nextPhotos.map((photo) => photo.id)]) dropUrl(id);
  notify();
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("写真を書き出せませんでした"));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl) {
  const match = String(dataUrl).match(/^data:([^;,]+)?(;base64)?,(.*)$/);
  if (!match) return null;
  const type = match[1] || "image/jpeg";
  const data = match[3] || "";
  if (match[2]) {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new Blob([bytes], { type });
  }
  return new Blob([decodeURIComponent(data)], { type });
}

async function exportBundle() {
  const rows = await getAll("photos");
  const exported = [];
  for (const row of rows) {
    exported.push({
      id: row.id,
      updatedAt: row.updatedAt,
      driveFileId: row.driveFileId || null,
      width: row.width || null,
      height: row.height || null,
      dataUrl: row.blob ? await blobToDataUrl(row.blob) : null,
    });
  }
  return {
    schema: 1,
    kind: "comike-shelf-backup",
    exportedAt: now(),
    circles,
    authors,
    books,
    tombstones,
    prefs: prefsOf(),
    photos: exported,
  };
}

function assertBundle(data) {
  if (!data || typeof data !== "object" || !isLibrary(data)) {
    throw new Error("このファイルはコミケ本棚のバックアップではありません");
  }
}

async function importBundle(data, { replace = false } = {}) {
  assertBundle(data);
  const importedPhotos = asList(data.photos).map((photo) => ({
    meta: {
      id: photo.id,
      updatedAt: photo.updatedAt || data.exportedAt || now(),
      driveFileId: photo.driveFileId || null,
      width: photo.width || null,
      height: photo.height || null,
    },
    blob: photo.dataUrl ? dataUrlToBlob(photo.dataUrl) : null,
  })).filter((photo) => photo.meta.id);
  if (replace) {
    const puts = importedPhotos.filter((photo) => photo.blob).map((photo) => ({ ...photo.meta, blob: photo.blob }));
    const nextPhotos = puts.map((photo) => ({
      id: photo.id,
      updatedAt: photo.updatedAt,
      driveFileId: photo.driveFileId,
      width: photo.width,
      height: photo.height,
      hasBlob: true,
    }));
    const nextSettings = {
      ...applyPrefs(settings, {
        ...(data.prefs || {}),
        updatedAt: data.prefs?.updatedAt || data.exportedAt || now(),
      }),
      lastSyncError: "",
    };
    const nextCircles = materializeCircles(data.circles, nextSettings);
    const nextBooks = asList(data.books).map(rememberBook);
    const db = await openDB();
    const tx = db.transaction(["circles", "authors", "books", "photos", "meta"], "readwrite");
    for (const name of ["circles", "authors", "books", "photos"]) tx.objectStore(name).clear();
    for (const item of nextCircles) tx.objectStore("circles").put(item);
    for (const item of asList(data.authors)) tx.objectStore("authors").put(item);
    for (const item of nextBooks) tx.objectStore("books").put(item);
    for (const photo of puts) tx.objectStore("photos").put(photo);
    tx.objectStore("meta").put(asList(data.tombstones), "tombstones");
    tx.objectStore("meta").put(nextSettings, "settings");
    await transactionDone(tx);
    for (const photo of photos) dropUrl(photo.id);
    circles = nextCircles;
    authors = asList(data.authors);
    books = nextBooks;
    photos = nextPhotos;
    tombstones = asList(data.tombstones);
    settings = nextSettings;
    notify();
    return;
  }
  const local = syncSnapshot();
  const remotePhotos = importedPhotos.map((photo) => ({ ...photo.meta, hasBlob: Boolean(photo.blob) }));
  const merged = mergeLibraries(local, {
    circles: asList(data.circles),
    authors: asList(data.authors),
    books: asList(data.books),
    photos: remotePhotos,
    tombstones: asList(data.tombstones),
    prefs: data.prefs || { eventName: "", updatedAt: data.exportedAt || "" },
  });
  const existing = await getAll("photos");
  const localBlobs = new Map(existing.map((row) => [row.id, row.blob]));
  const importedBlobs = new Map(importedPhotos.map((photo) => [photo.meta.id, photo.blob]));
  const localMeta = new Map(local.photos.map((photo) => [photo.id, photo]));
  const remoteMeta = new Map(remotePhotos.map((photo) => [photo.id, photo]));
  const puts = [];
  const nextPhotos = [];
  for (const meta of merged.photos) {
    const localItem = localMeta.get(meta.id);
    const remoteItem = remoteMeta.get(meta.id);
    let blob = localBlobs.get(meta.id) || null;
    const remoteNewer = remoteItem && (!localItem || String(remoteItem.updatedAt) > String(localItem.updatedAt));
    if (remoteNewer) blob = importedBlobs.get(meta.id) || blob;
    else if (!blob) blob = importedBlobs.get(meta.id) || null;
    nextPhotos.push({ ...meta, hasBlob: Boolean(blob) });
    if (blob || meta.driveFileId) puts.push({ ...meta, blob: blob || null });
  }
  const removed = photos
    .filter((photo) => !nextPhotos.some((item) => item.id === photo.id))
    .map((photo) => photo.id);
  const importedSettings = applyPrefs(settings, merged.prefs);
  const importedCircles = materializeCircles(merged.circles, importedSettings);
  await writeCore(
    {
      circles: importedCircles,
      authors: merged.authors,
      books: merged.books,
      tombstones: merged.tombstones,
      settings: applyPrefs(settings, merged.prefs),
      photos: nextPhotos,
    },
    { puts, deletes: removed },
  );
}

async function resetAll() {
  const kept = {
    ...defaultSettings(),
    clientId: settings.clientId,
  };
  const db = await openDB();
  const tx = db.transaction(["circles", "authors", "books", "photos", "meta"], "readwrite");
  for (const name of ["circles", "authors", "books", "photos"]) tx.objectStore(name).clear();
  tx.objectStore("meta").put([], "tombstones");
  tx.objectStore("meta").put(kept, "settings");
  await transactionDone(tx);
  for (const photo of photos) dropUrl(photo.id);
  circles = [];
  authors = [];
  books = [];
  photos = [];
  tombstones = [];
  settings = kept;
  notify();
}

export const store = {
  get circles() { return circles; },
  get authors() { return authors; },
  get books() { return books; },
  get settings() { return settings; },
  init,
  subscribe,
  getCircle,
  getAuthor,
  getBook,
  booksForCircle,
  booksForAuthor,
  circlesForAuthor,
  coverForCircle,
  coverForAuthor,
  photoUrl,
  readPhotoBlob,
  saveAuthor,
  saveCircle,
  saveBook,
  deleteCircle,
  deleteAuthor,
  deleteBook,
  updateSettings,
  selectEvent,
  selectedEvent,
  eventNames,
  touchOnline,
  syncSnapshot,
  writePhotoBlob,
  notePhotoDriveId,
  commitSync,
  exportBundle,
  importBundle,
  resetAll,
};

export { emptyLibrary };
