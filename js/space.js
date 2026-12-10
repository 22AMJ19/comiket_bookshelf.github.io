// ウェブカタログの配置表記を、日・ホール・場所・テーブルに分ける。
// 例: 1日目(火)東7Ｇ25a
// 文字の全角半角は NFKC で揃える。Ｇ → G、１ → 1、ｶ → カ。

export const HALLS = [
  "東1", "東2", "東3", "東4", "東5", "東6", "東7",
  "西1", "西2", "西3", "西4",
  "南1", "南2", "南3", "南4",
];

const HALL_RANGES = {
  東: [1, 7],
  西: [1, 4],
  南: [1, 4],
};

const TABLE_RANK = { "": 0, a: 1, b: 2, ab: 3 };

const LOC_RE = /([\p{Script=Hiragana}\p{Script=Katakana}A-Za-z]{1,4})\s*[-－ー−‐]?\s*(\d{1,4})\s*(ab|a|b)?/giu;

export const DAY_FILTERS = [
  { id: "all", label: "絞り込まない" },
  { id: "1", label: "1日目" },
  { id: "2", label: "2日目" },
  { id: "3", label: "3日目" },
  { id: "4", label: "4日目" },
  { id: "absent", label: "不参加" },
];

export const UNSET_FILTERS = [
  { id: "all", label: "絞り込まない" },
  { id: "unset", label: "未入力" },
];

export function emptySpace() {
  return {
    status: "unset",
    day: null,
    hall: null,
    block: null,
    number: null,
    table: null,
    source: "",
  };
}

export function canonBlock(block) {
  return [...String(block || "")].map((char) => char.toUpperCase()).join("");
}

function acceptedHall(area, num) {
  const range = HALL_RANGES[area];
  return Boolean(range && num >= range[0] && num <= range[1]);
}

export function hallIndex(hall) {
  const index = HALLS.indexOf(hall);
  return index === -1 ? 999 : index;
}

function blankOut(source, index, length) {
  return `${source.slice(0, index)}${" ".repeat(length)}${source.slice(index + length)}`;
}

function scoreLocation(match) {
  let score = 0;
  if (match[3]) score += 5;
  if ([...match[1]].length === 1) score += 3;
  if (match[2].length <= 2) score += 2;
  if (match[2].length >= 4 || Number(match[2]) > 120) score -= 4;
  return score;
}

export function parseSpace(input) {
  const source = String(input ?? "").trim();
  const warnings = [];
  if (!source) {
    return { ...emptySpace(), status: "empty", warnings, weekday: null };
  }
  const compact = source.normalize("NFKC").trim();
  if (/^(未参加|不参加|参加しない)$/.test(compact)) {
    return { ...emptySpace(), status: "absent", source, warnings, weekday: null };
  }

  let day = null;
  const dayMatch = compact.match(/(\d+)\s*日目/);
  if (dayMatch) {
    const value = Number(dayMatch[1]);
    if (value >= 1 && value <= 4) day = value;
    else warnings.push("何日目は1、2、3、4のいずれかです");
  }
  const weekdayMatch = compact.match(/([月火水木金土日])(?:曜|\))/);
  const weekday = weekdayMatch ? weekdayMatch[1] : null;

  const halls = [];
  const hallRe = /(東|西|南)\s*(\d{1,2})\s*(ホール)?/g;
  let hallMatch;
  while ((hallMatch = hallRe.exec(compact))) {
    const num = Number(hallMatch[2]);
    halls.push({
      area: hallMatch[1],
      num,
      hall: hallMatch[1] + String(num),
      index: hallMatch.index,
      raw: hallMatch[0],
      hasSuffix: Boolean(hallMatch[3]),
      ok: acceptedHall(hallMatch[1], num),
    });
  }
  const usable = halls.filter((hall) => hall.ok);
  const rejected = halls.filter((hall) => !hall.ok);
  if (!usable.length && rejected.length) {
    warnings.push(`ホール「${rejected[rejected.length - 1].hall}」は候補にありません`);
  }
  const chosen = usable.length
    ? [...usable].reverse().find((hall) => hall.hasSuffix) || usable[usable.length - 1]
    : null;

  let rest = compact;
  if (chosen) rest = blankOut(rest, chosen.index, chosen.raw.length);
  rest = rest
    .replace(/\d+\s*日目/g, " ")
    .replace(/[（(]\s*[月火水木金土日]\s*[)）]/g, " ")
    .replace(/[月火水木金土日]曜日?/g, " ")
    .replace(/ホール/g, " ")
    .replace(/(東|西|南)\s*地区/g, " ")
    .replace(/ブロック/g, " ")
    .replace(/[「」"'“”‘’]/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/コミックマーケット\s*\d+/g, " ")
    .replace(/マーケット\s*\d+/g, " ")
    .replace(/コミケ\s*\d+/g, " ")
    .replace(/\bC\s*\d{2,4}\b/gi, " ");

  const locations = [...rest.matchAll(LOC_RE)];
  let block = null;
  let number = null;
  let table = null;
  if (locations.length) {
    const best = [...locations].sort((a, b) => scoreLocation(b) - scoreLocation(a) || b.index - a.index)[0];
    block = canonBlock(best[1]);
    number = best[2];
    table = best[3] ? best[3].toLowerCase() : null;
    if (Number(number) > 120) warnings.push("場所の番号を確認してください");
  }

  if (!day && !chosen && !block) {
    warnings.push("分割できませんでした。各項目を直接入力してください");
    return { ...emptySpace(), status: "empty", source, warnings, weekday };
  }
  if (weekday && !day) warnings.push(`曜日（${weekday}）は見つかりましたが、何日目は入っていません`);

  return {
    status: "set",
    day,
    hall: chosen ? chosen.hall : null,
    block,
    number,
    table,
    source,
    warnings,
    weekday,
  };
}

// 1日目のあとに「東2ホール」だけの行が付いていても、1件として読む。
// 「N日目」が2回あれば、そこまでを2件に分ける。
export function parseSpaces(input) {
  const source = String(input ?? "").replace(/\r\n/g, "\n").trim();
  const warnings = [];
  if (!source) return { spaces: [], warnings };
  const marks = [...source.matchAll(/\d+\s*日目/g)];
  if (marks.length > 2) warnings.push("配置は2つまでです。3つ目以降は入れていません");
  const chunks = [];
  if (marks.length <= 1) chunks.push(source);
  else {
    for (let index = 0; index < Math.min(marks.length, 2); index += 1) {
      const start = index === 0 ? 0 : marks[index].index;
      const end = index === 0 ? marks[1].index : (marks[2] ? marks[2].index : source.length);
      chunks.push(source.slice(start, end).trim());
    }
  }
  const spaces = chunks.map((chunk) => {
    const parsed = parseSpace(chunk);
    warnings.push(...(parsed.warnings || []));
    return parsed;
  });
  return { spaces, warnings };
}

export function visibleSpaces(circle) {
  const listed = Array.isArray(circle?.spaces)
    ? circle.spaces.filter((space) => space?.status === "set").slice(0, 2)
    : [];
  if (listed.length) return listed;
  return [circle?.space || emptySpace()];
}

export function parseLocation(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return { block: null, number: null, table: null };
  const compact = raw.normalize("NFKC");
  const match = compact.match(/^([\p{Script=Hiragana}\p{Script=Katakana}A-Za-z]{1,4})\s*[-－ー−‐]?\s*(\d{1,4})\s*(ab|a|b)?$/iu);
  if (!match) return { error: "場所は文字と数字です。例: G25、イ28" };
  return {
    block: canonBlock(match[1]),
    number: match[2],
    table: match[3] ? match[3].toLowerCase() : null,
  };
}

export function locationText(space) {
  if (!space?.block && !space?.number) return "";
  return `${space.block || ""}${space.number || ""}`;
}

function visiblePart(value) {
  const text = String(value ?? "").trim();
  if (!text || text.toLowerCase() === "null") return "";
  return text;
}

export function formatSpace(space) {
  if (!space || !space.status || space.status === "unset") return "未入力";
  if (space.status === "absent") return "不参加";
  const day = [1, 2, 3, 4].includes(Number(space.day)) ? Number(space.day) : null;
  const hall = HALLS.includes(space.hall) ? space.hall : "";
  const table = ["a", "b", "ab"].includes(space.table) ? space.table : "";
  const place = `${visiblePart(space.block)}${visiblePart(space.number)}${table}`;
  const parts = [];
  if (day) parts.push(`${day}日目`);
  if (hall) parts.push(hall);
  if (place) parts.push(place);
  return parts.join(" ") || "未入力";
}

export function spaceTone(space) {
  if (!space || !space.status || space.status === "unset") return "unset";
  if (space.status === "absent") return "absent";
  return "set";
}

function leadSpace(circle) {
  const spaces = visibleSpaces(circle).filter((space) => space?.status === "set");
  const list = spaces.length ? spaces : visibleSpaces(circle);
  return [...list].sort((a, b) => (a.day || 9) - (b.day || 9) || hallIndex(a.hall) - hallIndex(b.hall))[0];
}

function sortTuple(circle) {
  const space = leadSpace(circle) || emptySpace();
  return [
    space.day || 9,
    hallIndex(space.hall),
    space.block || "\uffff",
    space.number ? Number(space.number) : 9999,
    TABLE_RANK[space.table] ?? 0,
    circle.name || "",
  ];
}

function compareTuple(a, b) {
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index];
    const right = b[index];
    if (typeof left === "string" || typeof right === "string") {
      const order = String(left).localeCompare(String(right), "ja");
      if (order) return order;
    } else if (left !== right) {
      return left < right ? -1 : 1;
    }
  }
  return 0;
}

export function compareCircles(a, b) {
  return compareTuple(sortTuple(a), sortTuple(b));
}

export function matchesCircleFilters(circle, filters = {}) {
  const spaces = visibleSpaces(circle);
  const day = filters.day || "all";
  const hall = filters.hall || "all";
  const unset = filters.unset || "all";
  const anySet = spaces.some((space) => space?.status === "set");
  const anyAbsent = spaces.some((space) => space?.status === "absent");
  const isUnset = !anySet && !anyAbsent;
  if (unset === "unset" && !isUnset) return false;
  if (day === "absent" && (anySet || !anyAbsent)) return false;
  const needsDay = ["1", "2", "3", "4"].includes(String(day));
  const needsHall = hall !== "all";
  if (needsDay || needsHall) {
    const hit = spaces.some((space) => {
      if (space?.status !== "set") return false;
      if (needsDay && String(space.day || "") !== String(day)) return false;
      if (needsHall && space.hall !== hall) return false;
      return true;
    });
    if (!hit) return false;
  }
  return true;
}
