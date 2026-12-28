#!/usr/bin/env node
/** Thin wrapper so `npm run archify -- doctor` hits the global Archify skill. */
import { spawnSync } from "node:child_process";
import { ARCHIFY_BIN as bin } from "./archifyBin.mjs";

const result = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: false,
});
process.exit(result.status ?? 1);
