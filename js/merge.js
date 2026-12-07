import { canonicalEvent, DEFAULT_EVENT, normalizeKnown } from "./events.js";

function newer(left, right) {
  return String(left || "") >= String(right || "");
}

function pickWinner(local, remote) {
  if (local && remote) return newer(local.updatedAt, remote.updatedAt) ? local : remote;
  return local || remote || null;
}

function withSpaces(winner, other) {
  if (!winner || Array.isArray(winner.spaces) || !Array.isArray(other?.spaces)) return winner;
  const first = winner.space && winner.space.status && winner.space.status !== "unset"
    ? winner.space
    : other.spaces[0];
  return { ...winner, spaces: [first, ...other.spaces.slice(1)].filter(Boolean).slice(0, 2) };
}

function mergeEventMaps(base = {}, overlay = {}) {
  const out = {};
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(overlay || {})]);
  for (const key of keys) {
    const previous = base?.[key];
    const next = overlay?.[key];
    if (!next) {
      if (previous) out[key] = previous;
      continue;
    }
    if (!previous || newer(next.updatedAt, previous.updatedAt)) out[key] = withSpaces(next, previous);
    else out[key] = withSpaces(previous, next);
  }
  return out;
}

function eventsForMerge(circle) {
  const events = { ...(circle?.events || {}) };
  if (Object.keys(events).length) return events;
  const space = circle?.space;
  const comment = String(circle?.comment || "").trim();
  const hasSpace = Boolean(space && space.status && space.status !== "unset");
  if (!hasSpace && !comment) return {};
  return {
    [DEFAULT_EVENT]: {
      comment,
      space,
      updatedAt: circle?.updatedAt || "",
    },
  };
}

export function mergeRecords(local = [], remote = [], tombstones = [], type, combine = null) {
  const slots = new Map();
  for (const item of remote) {
    if (item?.id) slots.set(item.id, { remote: item });
  }
  for (const item of local) {
    if (!item?.id) continue;
    const slot = slots.get(item.id) || {};
    slot.local = item;
    slots.set(item.id, slot);
  }
  const kept = [];
  for (const tomb of tombstones) {
    if (tomb?.type !== type || !tomb.id) continue;
    const winner = pickWinner(slots.get(tomb.id)?.local, slots.get(tomb.id)?.remote);
    if (winner && String(winner.updatedAt) > String(tomb.deletedAt)) continue;
    slots.delete(tomb.id);
    kept.push({ type, id: tomb.id, deletedAt: tomb.deletedAt, driveFileId: tomb.driveFileId || null });
  }
  const records = [];
  for (const slot of slots.values()) {
    const winner = pickWinner(slot.local, slot.remote);
    if (!winner) continue;
    records.push(combine && slot.local && slot.remote ? combine(slot.local, slot.remote, winner) : winner);
  }
  return { records, tombstones: kept };
}

export function mergePhotos(local = [], remote = [], tombstones = []) {
  const map = new Map();
  for (const item of remote) {
    if (item?.id) map.set(item.id, { remote: item, local: null });
  }
  for (const item of local) {
    if (!item?.id) continue;
    const slot = map.get(item.id) || { remote: null, local: null };
    slot.local = item;
    map.set(item.id, slot);
  }

  const keptTombs = [];
  for (const tomb of tombstones) {
    if (tomb?.type !== "photos" || !tomb.id) continue;
    const slot = map.get(tomb.id);
    const updatedAt = slot?.local?.updatedAt || slot?.remote?.updatedAt || "";
    if (updatedAt && String(updatedAt) > String(tomb.deletedAt)) continue;
    const driveFileId = tomb.driveFileId || slot?.local?.driveFileId || slot?.remote?.driveFileId || null;
    map.delete(tomb.id);
    keptTombs.push({ type: "photos", id: tomb.id, deletedAt: tomb.deletedAt, driveFileId });
  }

  const records = [];
  const download = [];
  const upload = [];
  for (const slot of map.values()) {
    const localItem = slot.local;
    const remoteItem = slot.remote;
    const localWins = Boolean(localItem) && (!remoteItem || newer(localItem.updatedAt, remoteItem.updatedAt));
    const winner = localWins ? localItem : remoteItem;
    const other = localWins ? remoteItem : localItem;
    const driveFileId = winner.driveFileId || other?.driveFileId || null;
    const meta = photoMeta({ ...winner, driveFileId });
    records.push(meta);
    if (localWins) {
      const changed = !remoteItem || String(localItem.updatedAt) > String(remoteItem.updatedAt) || !driveFileId;
      if (localItem.hasBlob && changed) upload.push(meta);
      else if (!localItem.hasBlob && driveFileId) download.push(meta);
    } else if (driveFileId && (!localItem?.hasBlob || String(remoteItem.updatedAt) > String(localItem.updatedAt))) {
      download.push(meta);
    }
  }
  return { records, download, upload, tombstones: keptTombs };
}

function photoMeta(item) {
  return {
    id: item.id,
    updatedAt: item.updatedAt,
    driveFileId: item.driveFileId || null,
    width: item.width || null,
    height: item.height || null,
  };
}

export function mergePrefs(local, remote) {
  const left = local || { eventName: "", updatedAt: "", knownEvents: [] };
  const right = remote || { eventName: "", updatedAt: "", knownEvents: [] };
  const winner = newer(left.updatedAt, right.updatedAt) ? left : right;
  return {
    eventName: canonicalEvent(winner.eventName) || "",
    updatedAt: winner.updatedAt || "",
    knownEvents: normalizeKnown([...(left.knownEvents || []), ...(right.knownEvents || [])]),
  };
}

function uniqueIds(ids) {
  const seen = new Set();
  const out = [];
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function photoIdsOf(book) {
  if (!book) return [];
  if (Array.isArray(book.photoIds)) return uniqueIds(book.photoIds);
  return uniqueIds(book.photoId ? [book.photoId] : []);
}

// 新しい側が photoIds を持っていればその枚数を信じる。古い photoId だけなら、もう一方のおまけを残す。
export function mergeBookPhotos(local, remote, winner) {
  const other = winner === local ? remote : local;
  const ids = Array.isArray(winner?.photoIds)
    ? photoIdsOf(winner)
    : uniqueIds([...photoIdsOf(winner), ...photoIdsOf(other)]);
  return { ...winner, photoIds: ids, photoId: ids[0] || null };
}

export function mergeLibraries(local, remote) {
  const tombs = [...(local.tombstones || []), ...(remote.tombstones || [])];
  const circles = mergeRecords(local.circles, remote.circles, tombs, "circles", (localCircle, remoteCircle, winner) => {
    const other = winner === localCircle ? remoteCircle : localCircle;
    const aliases = Array.isArray(winner?.aliases)
      ? winner.aliases
      : (Array.isArray(other?.aliases) ? other.aliases : []);
    return {
      ...winner,
      aliases,
      events: mergeEventMaps(eventsForMerge(remoteCircle), eventsForMerge(localCircle)),
    };
  });
  const authors = mergeRecords(local.authors, remote.authors, tombs, "authors");
  const books = mergeRecords(local.books, remote.books, tombs, "books", mergeBookPhotos);
  const photos = mergePhotos(local.photos, remote.photos, tombs);
  return {
    circles: circles.records,
    authors: authors.records,
    books: books.records.map((book) => {
      const photoIds = photoIdsOf(book);
      return { ...book, photoIds, photoId: photoIds[0] || null };
    }),
    photos: photos.records,
    tombstones: [
      ...circles.tombstones,
      ...authors.tombstones,
      ...books.tombstones,
      ...photos.tombstones,
    ],
    downloadPhotos: photos.download,
    uploadPhotos: photos.upload,
    prefs: mergePrefs(local.prefs, remote.prefs),
  };
}

export function emptyLibrary() {
  return {
    schema: 1,
    circles: [],
    authors: [],
    books: [],
    photos: [],
    tombstones: [],
    prefs: { eventName: "", updatedAt: "", knownEvents: [] },
  };
}

export function isLibrary(value) {
  return Boolean(
    value
    && value.schema === 1
    && Array.isArray(value.circles)
    && Array.isArray(value.authors)
    && Array.isArray(value.books)
    && Array.isArray(value.photos),
  );
}
