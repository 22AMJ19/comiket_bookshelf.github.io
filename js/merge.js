// 更新時刻が新しいレコードを残す。削除は墓標が更新より新しければ優先する。

function newer(left, right) {
  return String(left || "") >= String(right || "");
}

export function mergeRecords(local = [], remote = [], tombstones = [], type) {
  const map = new Map();
  for (const item of remote) {
    if (item?.id) map.set(item.id, item);
  }
  for (const item of local) {
    if (!item?.id) continue;
    const previous = map.get(item.id);
    if (!previous || newer(item.updatedAt, previous.updatedAt)) map.set(item.id, item);
  }
  const kept = [];
  for (const tomb of tombstones) {
    if (tomb?.type !== type || !tomb.id) continue;
    const item = map.get(tomb.id);
    if (item && String(item.updatedAt) > String(tomb.deletedAt)) continue;
    map.delete(tomb.id);
    kept.push({ type, id: tomb.id, deletedAt: tomb.deletedAt, driveFileId: tomb.driveFileId || null });
  }
  return { records: [...map.values()], tombstones: kept };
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
  const left = local || { eventName: "", updatedAt: "" };
  const right = remote || { eventName: "", updatedAt: "" };
  return newer(left.updatedAt, right.updatedAt) ? { ...left } : { ...right };
}

export function mergeLibraries(local, remote) {
  const tombs = [...(local.tombstones || []), ...(remote.tombstones || [])];
  const circles = mergeRecords(local.circles, remote.circles, tombs, "circles");
  const authors = mergeRecords(local.authors, remote.authors, tombs, "authors");
  const books = mergeRecords(local.books, remote.books, tombs, "books");
  const photos = mergePhotos(local.photos, remote.photos, tombs);
  return {
    circles: circles.records,
    authors: authors.records,
    books: books.records,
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
    prefs: { eventName: "", updatedAt: "" },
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
