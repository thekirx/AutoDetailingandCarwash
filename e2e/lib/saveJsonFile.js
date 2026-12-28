// Save a small JSON cache file by writing a temp file and renaming it over the old one.
// On Windows the rename fails with EPERM / EBUSY / EACCES while OneDrive or another worker has the file open.
// It retries for a moment; if the file stays locked it gives up quietly (returns false): the caller still has
// the data in memory, and the next run simply writes the cache again (D-091).
import fs from 'node:fs'

const LOCKED = new Set(['EPERM', 'EBUSY', 'EACCES'])

export async function saveJsonFile(file, data, { rename = fs.renameSync, tries = 8, waitMs = 150 } = {}) {
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data))
  for (let i = 1; ; i++) {
    try {
      rename(tmp, file)
      return true
    } catch (err) {
      if (!LOCKED.has(err?.code)) { fs.rmSync(tmp, { force: true }); throw err }
      if (i >= tries) { fs.rmSync(tmp, { force: true }); return false }
      await new Promise((r) => setTimeout(r, waitMs * i))
    }
  }
}
