// Which edges of a horizontally scrolling tab bar hide more tabs (D-018). 2 px of slack absorbs sub-pixel widths.
const SLACK = 2

export function tabOverflowEdges({ scrollLeft = 0, scrollWidth = 0, clientWidth = 0 } = {}) {
  const hidden = scrollWidth - clientWidth
  if (!(hidden > SLACK)) return { start: false, end: false }
  return { start: scrollLeft > SLACK, end: scrollLeft < hidden - SLACK }
}
