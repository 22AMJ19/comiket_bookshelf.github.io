const tests = [];

function same(left, right) {
  if (Object.is(left, right)) return true;
  if (typeof left !== "object" || typeof right !== "object" || !left || !right) return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => same(left[key], right[key]));
}

export const assert = {
  equal(actual, expected) {
    if (!Object.is(actual, expected)) {
      throw new Error(`${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
    }
  },
  deepEqual(actual, expected) {
    if (!same(actual, expected)) {
      throw new Error(`${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
    }
  },
  ok(value) {
    if (!value) throw new Error("expected truthy");
  },
};

export function test(name, fn) {
  tests.push({ name, fn });
}

export async function run() {
  const failures = [];
  let passed = 0;
  for (const item of tests) {
    try {
      await item.fn();
      passed += 1;
    } catch (error) {
      failures.push(`${item.name}: ${error?.message || error}`);
    }
  }
  return { ok: failures.length === 0, passed, failures };
}
