// Judges the answers of scripts/prove-concurrency.mjs (many people at the same moment). Pure: no network.
const result = (checks) => {
  const failed = checks.filter((c) => !c.ok).map((c) => c.key)
  return { ok: failed.length === 0, failed, checks }
}

/** Queue numbers asked for at once: each caller gets its own number, 1..N, and the counter ends at N. */
export function queueNumberVerdict({ asked, numbers = [], counter, errors = [] }) {
  const sorted = [...numbers].sort((a, b) => a - b)
  return result([
    { key: 'no_errors', ok: errors.length === 0 },
    { key: 'answered', ok: numbers.length === asked },
    { key: 'distinct', ok: new Set(numbers).size === numbers.length },
    { key: 'no_gaps', ok: sorted.length > 0 && sorted.every((n, i) => n === i + 1) },
    { key: 'counter_matches', ok: counter === numbers.length },
  ])
}

/** One person tapping Clock in many times at once: one attendance row for the day, every tap answered. */
export function clockInRaceVerdict({ taps, answered, rows, errors = [] }) {
  return result([
    { key: 'no_errors', ok: errors.length === 0 },
    { key: 'answered', ok: answered === taps },
    { key: 'one_row', ok: rows === 1 },
  ])
}

/** A burst of reads from many signed-in people: no error, and nobody waits past the limit. */
export function burstVerdict({ requests, errors, slowestMs }, { limitMs = 8000 } = {}) {
  return result([
    { key: 'some_requests', ok: requests > 0 },
    { key: 'no_errors', ok: errors === 0 },
    { key: 'within_limit', ok: slowestMs <= limitMs },
  ])
}
