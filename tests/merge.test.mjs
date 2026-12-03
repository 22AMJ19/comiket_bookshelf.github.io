import { assert, test } from "./harness.mjs";
import { mergeLibraries, mergeRecords } from "../js/merge.js";

test("更新が新しいレコードを残し、両方にあるものは片方にまとめる", () => {
  const merged = mergeRecords(
    [{ id: "a", name: "local", updatedAt: "2026-01-02T00:00:00.000Z" }],
    [
      { id: "a", name: "remote", updatedAt: "2026-01-01T00:00:00.000Z" },
      { id: "b", name: "remote-only", updatedAt: "2026-01-01T00:00:00.000Z" },
    ],
    [],
    "circles",
  );
  assert.deepEqual(merged.records.map((item) => item.name).sort(), ["local", "remote-only"]);
});

test("削除の墓標は、それより古いレコードを戻さない", () => {
  const merged = mergeRecords(
    [{ id: "a", name: "old", updatedAt: "2026-01-01T00:00:00.000Z" }],
    [],
    [{ type: "circles", id: "a", deletedAt: "2026-01-02T00:00:00.000Z" }],
    "circles",
  );
  assert.equal(merged.records.length, 0);
  assert.equal(merged.tombstones.length, 1);
});

test("削除より新しい編集はレコードを残す", () => {
  const merged = mergeRecords(
    [{ id: "a", name: "revived", updatedAt: "2026-01-03T00:00:00.000Z" }],
    [],
    [{ type: "circles", id: "a", deletedAt: "2026-01-02T00:00:00.000Z" }],
    "circles",
  );
  assert.equal(merged.records[0].name, "revived");
  assert.equal(merged.tombstones.length, 0);
});

test("写真は新しい側を送り、持っていない側は受け取る", () => {
  const merged = mergeLibraries(
    {
      circles: [],
      authors: [],
      books: [],
      tombstones: [],
      prefs: { eventName: "C109", updatedAt: "2026-01-02T00:00:00.000Z" },
      photos: [{ id: "p1", updatedAt: "2026-01-02T00:00:00.000Z", driveFileId: null, hasBlob: true }],
    },
    {
      circles: [],
      authors: [],
      books: [],
      tombstones: [],
      prefs: { eventName: "", updatedAt: "" },
      photos: [{ id: "p2", updatedAt: "2026-01-01T00:00:00.000Z", driveFileId: "file-2" }],
    },
  );
  assert.deepEqual(merged.uploadPhotos.map((item) => item.id), ["p1"]);
  assert.deepEqual(merged.downloadPhotos.map((item) => item.id), ["p2"]);
  assert.equal(merged.prefs.eventName, "C109");
});

test("同じ写真で手元が新しければ、既存のDriveファイルを上書きする", () => {
  const merged = mergeLibraries(
    {
      circles: [],
      authors: [],
      books: [],
      tombstones: [],
      photos: [{ id: "p1", updatedAt: "2026-01-03T00:00:00.000Z", driveFileId: null, hasBlob: true }],
    },
    {
      circles: [],
      authors: [],
      books: [],
      tombstones: [],
      photos: [{ id: "p1", updatedAt: "2026-01-01T00:00:00.000Z", driveFileId: "file-1" }],
    },
  );
  assert.equal(merged.uploadPhotos[0].driveFileId, "file-1");
  assert.equal(merged.downloadPhotos.length, 0);
});
