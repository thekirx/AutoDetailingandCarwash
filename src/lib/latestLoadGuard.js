/**
 * D-114: when a screen starts a new load before the last one answered (a period or branch switch, a live reload),
 * only the newest load may change the screen. An older answer that arrives late is dropped.
 *
 *   const guard = createLatestLoadGuard()
 *   async function load() {
 *     const isCurrent = guard.begin()
 *     const rows = await fetchRows()
 *     if (!isCurrent()) return
 *     setRows(rows)
 *   }
 */
export function createLatestLoadGuard() {
  let latest = 0
  return {
    /** Start a load; the returned check is true until another load starts or the guard is cancelled. */
    begin() {
      const mine = ++latest
      return () => mine === latest
    },
    /** Make every load in flight stale, for example when the screen closes. */
    cancel() {
      latest += 1
    },
  }
}
