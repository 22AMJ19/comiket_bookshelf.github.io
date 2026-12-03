export const DEFAULT_EVENT = "C109";

export function canonicalEvent(value) {
  const text = String(value || "").normalize("NFKC").replace(/\s+/g, "");
  const match = text.match(/^(?:コミックマーケット|コミケ|C)?(\d{2,3})$/i);
  if (!match) return "";
  const number = Number(match[1]);
  if (!Number.isInteger(number) || number < 1) return "";
  return `C${number}`;
}

export function eventNumber(name) {
  const canonical = canonicalEvent(name);
  return canonical ? Number(canonical.slice(1)) : 0;
}

export function normalizeKnown(values) {
  const seen = new Set();
  const names = [];
  for (const value of values || []) {
    const name = canonicalEvent(value);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  return names;
}

export function listEvents({ circles = [], knownEvents = [] } = {}) {
  const names = new Set([DEFAULT_EVENT]);
  for (const name of normalizeKnown(knownEvents)) names.add(name);
  for (const circle of circles || []) {
    for (const key of Object.keys(circle?.events || {})) {
      const name = canonicalEvent(key);
      if (name) names.add(name);
    }
  }
  return [...names].sort((a, b) => eventNumber(b) - eventNumber(a));
}

export function chosenEvent(settings, circles = []) {
  const names = listEvents({ circles, knownEvents: settings?.knownEvents });
  const current = canonicalEvent(settings?.eventName);
  if (current && names.includes(current)) return current;
  return names[0] || DEFAULT_EVENT;
}
