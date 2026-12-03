import "./space.test.mjs";
import "./merge.test.mjs";
import "./util.test.mjs";
import "./events.test.mjs";
import { run } from "./harness.mjs";

const result = await run();
if (!result.ok) {
  console.error(result.failures.join("\n"));
  process.exit(1);
}
console.log(`ok ${result.passed}`);
