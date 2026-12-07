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

test("別の回の配置は、片方の更新で消えない", () => {
  const merged = mergeLibraries(
    {
      circles: [{
        id: "c",
        name: "local",
        updatedAt: "2026-02-01T00:00:00.000Z",
        comment: "朝",
        space: { status: "set", day: 1, hall: "東7", block: "G", number: "25", table: "a" },
      }],
      authors: [],
      books: [],
      photos: [],
      tombstones: [],
      prefs: { eventName: "C109", updatedAt: "2026-02-02T00:00:00.000Z", knownEvents: ["C109"] },
    },
    {
      circles: [{
        id: "c",
        name: "remote",
        updatedAt: "2026-03-01T00:00:00.000Z",
        events: {
          C110: { comment: "次", space: { status: "absent" }, updatedAt: "2026-03-01T00:00:00.000Z" },
        },
      }],
      authors: [],
      books: [],
      photos: [],
      tombstones: [],
      prefs: { eventName: "C110", updatedAt: "2026-03-02T00:00:00.000Z", knownEvents: ["C110"] },
    },
  );
  const circle = merged.circles[0];
  assert.equal(circle.name, "remote");
  assert.equal(circle.events.C109.comment, "朝");
  assert.equal(circle.events.C110.comment, "次");
  assert.equal(merged.prefs.eventName, "C110");
  assert.deepEqual([...merged.prefs.knownEvents].sort(), ["C109", "C110"]);
});

test("同じ回は、その回の更新時刻が新しい配置を残す", () => {
  const merged = mergeLibraries(
    {
      circles: [{
        id: "c",
        name: "local",
        updatedAt: "2026-01-01T00:00:00.000Z",
        events: {
          C109: { comment: "新しい配置", updatedAt: "2026-04-01T00:00:00.000Z", space: { status: "absent" } },
        },
      }],
      authors: [],
      books: [],
      photos: [],
      tombstones: [],
    },
    {
      circles: [{
        id: "c",
        name: "remote",
        updatedAt: "2026-03-01T00:00:00.000Z",
        events: {
          C109: { comment: "古い配置", updatedAt: "2026-02-01T00:00:00.000Z", space: { status: "unset" } },
        },
      }],
      authors: [],
      books: [],
      photos: [],
      tombstones: [],
    },
  );
  assert.equal(merged.circles[0].name, "remote");
  assert.equal(merged.circles[0].events.C109.comment, "新しい配置");
});

test("本の複数写真は、新しい側の枚数を残す", () => {
  const merged = mergeLibraries(
    {
      circles: [],
      authors: [],
      books: [{ id: "b", title: "local", updatedAt: "2026-02-01T00:00:00.000Z", photoId: "p1" }],
      photos: [],
      tombstones: [],
    },
    {
      circles: [],
      authors: [],
      books: [{
        id: "b",
        title: "remote",
        updatedAt: "2026-03-01T00:00:00.000Z",
        photoIds: ["p1", "p2"],
        photoId: "p1",
      }],
      photos: [],
      tombstones: [],
    },
  );
  assert.equal(merged.books[0].title, "remote");
  assert.deepEqual(merged.books[0].photoIds, ["p1", "p2"]);
  assert.equal(merged.books[0].photoId, "p1");
});

test("古いphotoIdだけでは、後から足した写真を消さない", () => {
  const merged = mergeLibraries(
    {
      circles: [],
      authors: [],
      books: [{ id: "b", title: "newer-legacy", updatedAt: "2026-04-01T00:00:00.000Z", photoId: "p1" }],
      photos: [],
      tombstones: [],
    },
    {
      circles: [],
      authors: [],
      books: [{
        id: "b",
        title: "older-multi",
        updatedAt: "2026-03-01T00:00:00.000Z",
        photoIds: ["p1", "p2"],
        photoId: "p1",
      }],
      photos: [],
      tombstones: [],
    },
  );
  assert.equal(merged.books[0].title, "newer-legacy");
  assert.deepEqual(merged.books[0].photoIds, ["p1", "p2"]);
});

test("写真を外した本は、明示した枚数だけ残す", () => {
  const merged = mergeLibraries(
    {
      circles: [],
      authors: [],
      books: [{
        id: "b",
        title: "trimmed",
        updatedAt: "2026-05-01T00:00:00.000Z",
        photoIds: ["p2"],
        photoId: "p2",
      }],
      photos: [],
      tombstones: [],
    },
    {
      circles: [],
      authors: [],
      books: [{
        id: "b",
        title: "old",
        updatedAt: "2026-04-01T00:00:00.000Z",
        photoIds: ["p1", "p2"],
        photoId: "p1",
      }],
      photos: [],
      tombstones: [],
    },
  );
  assert.deepEqual(merged.books[0].photoIds, ["p2"]);
  assert.equal(merged.books[0].photoId, "p2");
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

function circlePair(local, remote) {
  const base = { authors: [], books: [], photos: [], tombstones: [] };
  return mergeLibraries(
    { ...base, circles: [local] },
    { ...base, circles: [remote] },
  ).circles[0];
}

test("別名を知らない新しい記録は、既存の別名を消さない", () => {
  const circle = circlePair(
    { id: "c", name: "表示名", aliases: ["別の名前"], updatedAt: "2026-03-01T00:00:00.000Z" },
    { id: "c", name: "表示名", updatedAt: "2026-05-01T00:00:00.000Z" },
  );
  assert.equal(circle.name, "表示名");
  assert.deepEqual(circle.aliases, ["別の名前"]);
});

test("配置を知らない新しい記録は、2つ目の配置を消さない", () => {
  const circle = circlePair(
    {
      id: "c",
      name: "local",
      updatedAt: "2026-04-01T00:00:00.000Z",
      events: {
        C109: {
          comment: "古",
          updatedAt: "2026-04-01T00:00:00.000Z",
          space: { status: "set", day: 1, hall: "東2" },
          spaces: [
            { status: "set", day: 1, hall: "東2" },
            { status: "set", day: 2, hall: "西1" },
          ],
        },
      },
    },
    {
      id: "c",
      name: "remote",
      updatedAt: "2026-05-01T00:00:00.000Z",
      events: {
        C109: {
          comment: "新",
          updatedAt: "2026-05-01T00:00:00.000Z",
          space: { status: "set", day: 1, hall: "東2" },
        },
      },
    },
  );
  assert.equal(circle.events.C109.comment, "新");
  assert.equal(circle.events.C109.spaces[1].hall, "西1");
});

test("別名を空にした新しい記録は、古い別名を戻さない", () => {
  const circle = circlePair(
    { id: "c", name: "表示名", aliases: [], updatedAt: "2026-05-01T00:00:00.000Z" },
    { id: "c", name: "表示名", aliases: ["古い別名"], updatedAt: "2026-04-01T00:00:00.000Z" },
  );
  assert.deepEqual(circle.aliases, []);
});
