#!/usr/bin/env node
import { run } from "../dist/cli.js";

try {
  process.exitCode = run(process.argv.slice(2));
} catch (e) {
  process.stderr.write(`wc-app-signature: ${e && e.message ? e.message : e}\n`);
  process.exitCode = 1;
}
