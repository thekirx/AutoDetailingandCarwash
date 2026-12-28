/**
 * D-115: run async jobs one after another per key (for example one car's customer notices), while jobs for
 * different keys still run side by side. The caller never waits on the queue unless it awaits the returned promise.
 * A failed job rejects its own promise and never blocks the next job for that key.
 */
export function createOrderedPerKey() {
  const tails = new Map()
  return {
    run(key, job) {
      const before = tails.get(key) || Promise.resolve()
      const mine = before.then(job, job)
      const tail = mine.then(() => {}, () => {})
      tails.set(key, tail)
      tail.then(() => { if (tails.get(key) === tail) tails.delete(key) })
      return mine
    },
    /** How many keys still have a job running or waiting. */
    size() {
      return tails.size
    },
  }
}
