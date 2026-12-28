// D-091: on Windows (OneDrive, or another worker reading the file) replacing .auth/<target>-<id>.json can fail
// with EPERM / EBUSY / EACCES. The session in memory is still good, so saving the cache must never fail a test.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import { saveJsonFile } from '../e2e/lib/saveJsonFile.js'

const lockedError = (code) => Object.assign(new Error(`${code}: operation not permitted, rename`), { code })

it('retries a locked rename and then replaces the file', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'save-json-'))
  const file = path.join(dir, 'vercel-investor.json')
  writeFileSync(file, '{"old":true}')
  let calls = 0
  const rename = (a, b) => { calls++; if (calls < 3) throw lockedError('EPERM'); return renameReal(a, b) }
  const { renameSync: renameReal } = await import('node:fs')
  const saved = await saveJsonFile(file, { fresh: 1 }, { rename, waitMs: 1 })
  assert.equal(saved, true)
  assert.equal(calls, 3)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { fresh: 1 })
})

it('gives up quietly when the file stays locked and leaves no temp file behind', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'save-json-'))
  const file = path.join(dir, 'vercel-investor.json')
  const rename = () => { throw lockedError('EBUSY') }
  const saved = await saveJsonFile(file, { fresh: 1 }, { rename, waitMs: 1, tries: 4 })
  assert.equal(saved, false)
  assert.equal(existsSync(`${file}.${process.pid}.tmp`), false)
})

it('still throws errors that are not a lock (a real bug should show)', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'save-json-'))
  const rename = () => { throw lockedError('ENOSPC') }
  await assert.rejects(saveJsonFile(path.join(dir, 'x.json'), {}, { rename, waitMs: 1 }), /ENOSPC/)
})

it('the live fixture saves sessions through saveJsonFile, not a bare renameSync', () => {
  const src = readFileSync('e2e/fixtures/live.js', 'utf8')
  assert.match(src, /saveJsonFile\(/)
  assert.doesNotMatch(src, /fs\.renameSync\(tmp, file\)/)
})
