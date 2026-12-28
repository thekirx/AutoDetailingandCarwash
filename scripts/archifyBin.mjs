// Where the Archify CLI lives on this machine. ARCHIFY_BIN wins; otherwise the first skills folder that has it
// (~/.claude/skills since the 2026 skills move; ~/.agents and ~/.cursor for older installs).
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

export const ARCHIFY_CANDIDATES = [
  process.env.ARCHIFY_BIN,
  ...['.claude', '.agents', '.cursor'].map((dir) => path.join(homedir(), dir, 'skills', 'archify', 'bin', 'archify.mjs')),
].filter(Boolean)

export const ARCHIFY_BIN = ARCHIFY_CANDIDATES.find((p) => fs.existsSync(p)) || ARCHIFY_CANDIDATES[0]
