// Rules that are the same up to a mirror image or a swap of colours. The dataset tests one rule of each
// such family, its smallest code, and the others get the same verdict. No imports: scripts/dataset-page.ts
// also puts this file into public/dataset.html.

const fromDigits = (digits, k) => digits.reduce((code, d, i) => code + d * k ** i, 0)
const digitsOf = (code, k, length) => Array.from({ length }, (_, i) => Math.floor(code / k ** i) % k)

function mirror({ states: k, local }, code) {
  if (!local) return code // the sum does not know left from right
  const rule = digitsOf(code, k, k ** 3)
  return fromDigits(rule.map((_, i) => rule[(i % k) * k * k + (Math.floor(i / k) % k) * k + Math.floor(i / k / k)]), k)
}

// Colour v becomes k - 1 - v: the entries are read backwards, and each is replaced too.
function swap({ states: k, cells, local }, code) {
  const rule = digitsOf(code, k, local ? k ** 3 : cells * (k - 1) + 1)
  return fromDigits(rule.map((_, i) => k - 1 - rule[rule.length - 1 - i]), k)
}

/**
 * The other codes of the family, smallest first, with what turns `code` into them. `space` is
 * { states, cells, local, init }: local = elementary numbering, otherwise totalistic. A single cell
 * stays one under a mirror image but not under a swap, which turns the empty background into a full one.
 */
export function equivalents(space, code) {
  const mirrored = mirror(space, code)
  const all = [{ code: mirrored, mirrored: true, swapped: false }]
  if (space.init !== 'single') {
    all.push({ code: swap(space, code), mirrored: false, swapped: true }, { code: swap(space, mirrored), mirrored: true, swapped: true })
  }
  // A rule can be its own mirror image; then the shorter way to the others is meant.
  const cost = (e) => Number(e.mirrored) + Number(e.swapped)
  const found = new Map()
  for (const e of all.sort((a, b) => cost(a) - cost(b))) if (e.code !== code && !found.has(e.code)) found.set(e.code, e)
  return [...found.values()].sort((a, b) => a.code - b.code)
}

/** The code whose test decides for the whole family. */
export function representative(space, code) {
  return Math.min(code, ...equivalents(space, code).map((e) => e.code))
}
