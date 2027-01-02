// Repeating patterns in the "custom field" seed: a few state digits written
// many times into the initial row. No Vue, no DOM.

/** `pattern` repeated from the first cell until the row of `width` cells is full ('' for an empty pattern). */
export function fillWithPattern(pattern: string, width: number): string {
  if (!pattern || !(width >= 1)) {
    return ''
  }
  const cells = Math.floor(width)
  return pattern.repeat(Math.ceil(cells / pattern.length)).slice(0, cells)
}

/**
 * Appends `pattern` to the seed `times` times, cut at the row width. A seed of
 * one or two background cells is what "clear" leaves, so it counts as empty.
 */
export function appendPattern(seed: string, pattern: string, times: number, width: number): string {
  const start = /^0{1,2}$/.test(seed) ? '' : seed
  const free = Math.floor(width) - start.length
  if (!pattern || !(times >= 1) || !(free > 0)) {
    return seed
  }
  const count = Math.min(Math.floor(times), Math.ceil(free / pattern.length))
  return start + pattern.repeat(count).slice(0, free)
}
