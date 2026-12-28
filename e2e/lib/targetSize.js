// WCAG 2.2 AA 2.5.8 Target Size (Minimum), used by the page walk on phones (D-012). Pure geometry, unit-tested
// in tests/targetSize.test.js. A target is { x, y, w, h, label, inline? } in CSS px (getBoundingClientRect).
const MIN = 24
const R = MIN / 2

const centre = (a) => ({ cx: a.x + a.w / 2, cy: a.y + a.h / 2 })
const distToRect = (px, py, b) => Math.hypot(Math.max(b.x - px, 0, px - (b.x + b.w)), Math.max(b.y - py, 0, py - (b.y + b.h)))

/** Targets that fail 2.5.8: under 24×24, not a link inside a sentence, and too close to another target. */
export function targetSizeFailures(targets) {
  const small = (a) => a.w < MIN || a.h < MIN
  return targets
    .filter((a) => small(a) && !a.inline)
    .filter((a) => {
      const { cx, cy } = centre(a)
      return targets.some((b) => {
        if (b === a) return false
        if (distToRect(cx, cy, b) < R) return true // the 24 px circle touches another target
        if (!small(b)) return false
        const o = centre(b)
        return Math.hypot(cx - o.cx, cy - o.cy) < MIN // ...or another small target's circle
      })
    })
    .map((a) => ({ label: a.label, text: `${a.label} (${Math.round(a.w)}×${Math.round(a.h)})` }))
}
