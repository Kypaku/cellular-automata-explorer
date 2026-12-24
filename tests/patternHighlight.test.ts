// Highlighting patterns on the main diagram: finding them (utils/analysis/patternHighlight)
// and colouring the canvas (composables/usePatternHighlight).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { markRaw, nextTick, ref, shallowRef } from 'vue'
import { countPatterns, matchPatterns } from '../src/utils/caAnalysis'
import { usePatternHighlight } from '../src/composables/usePatternHighlight'
import { CA_PIXEL_SIZE, CUSTOM_ANY, HIGHLIGHT_COLORS } from '../src/constants/ca'
import type { HighlightPattern } from '../src/types/ca'

const field = (...rows: string[]) => rows.map((row) => Uint8Array.from(row, Number))
const pattern = (width: number, height: number, cells: number[]): HighlightPattern => ({
  id: 1, width, height, cells, color: '#ff0000',
})

describe('countPatterns', () => {
  it('counts a pattern at any position, most frequent first', () => {
    expect(countPatterns(field('01010', '00000'), 2, 1)).toEqual({
      total: 3,
      patterns: [
        { cells: [0, 0], count: 4 },
        { cells: [0, 1], count: 2 },
        { cells: [1, 0], count: 2 },
      ],
    })
  })

  it('returns only the most frequent ones when limited, but counts them all', () => {
    expect(countPatterns(field('01010', '00000'), 2, 1, 1)).toEqual({ total: 3, patterns: [{ cells: [0, 0], count: 4 }] })
  })

  it('keeps the cells row by row', () => {
    expect(countPatterns(field('12', '30'), 2, 2)).toEqual({ total: 1, patterns: [{ cells: [1, 2, 3, 0], count: 1 }] })
  })

  it('finds nothing in an empty field or when the pattern does not fit', () => {
    expect(countPatterns([], 2, 2).total).toBe(0)
    expect(countPatterns(field('01'), 3, 1).total).toBe(0)
    expect(countPatterns(field('01'), 1, 2).total).toBe(0)
  })
})

describe('matchPatterns', () => {
  it('marks every cell of every place, also off the block grid', () => {
    const { owner, counts } = matchPatterns(field('0110', '0110', '0000'), [pattern(2, 2, [1, 1, 1, 1])])
    expect(counts).toEqual([1])
    expect(Array.from(owner)).toEqual([0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0])
  })

  it('counts overlapping places', () => {
    const { owner, counts } = matchPatterns(field('01110'), [pattern(2, 1, [1, 1])])
    expect(counts).toEqual([2])
    expect(Array.from(owner)).toEqual([0, 1, 1, 1, 0])
  })

  it('gives a shared cell to the earlier pattern of the list', () => {
    const { owner, counts } = matchPatterns(field('012'), [pattern(2, 1, [1, 2]), pattern(2, 1, [0, 1])])
    expect(counts).toEqual([1, 1])
    expect(Array.from(owner)).toEqual([2, 1, 1])
  })

  it('takes "any" cells as wildcards, but ignores a pattern made only of them', () => {
    const rows = field('10201')
    expect(matchPatterns(rows, [pattern(3, 1, [1, CUSTOM_ANY, 2])]).counts).toEqual([1])
    expect(matchPatterns(rows, [pattern(2, 1, [CUSTOM_ANY, CUSTOM_ANY])])).toEqual({
      owner: new Uint16Array(5), counts: [0],
    })
  })
})

describe('usePatternHighlight', () => {
  afterEach(() => vi.unstubAllGlobals())

  function fakeCanvas(log: string[], name: string) {
    const ctx = {
      fillStyle: '',
      globalCompositeOperation: 'source-over',
      fillRect: (...rect: number[]) => log.push(`${name} ${ctx.globalCompositeOperation} ${ctx.fillStyle} ${rect}`),
      drawImage: (source: { name: string }) => log.push(`${name} <- ${source.name}`),
    }
    return markRaw({ name, width: 9, height: 3, getContext: () => ctx }) as unknown as HTMLCanvasElement
  }

  function setup() {
    const log: string[] = []
    vi.stubGlobal('document', { createElement: () => fakeCanvas(log, 'copy') })
    const grid = shallowRef(field('011'))
    const api = usePatternHighlight({ canvasRef: ref(fakeCanvas(log, 'main')), grid })
    return { log, grid, api, take: () => log.splice(0) }
  }

  const P = CA_PIXEL_SIZE

  it('colours the places, and restores the plain diagram when the pattern is removed', async () => {
    const { api, take } = setup()
    api.addPattern(2, 1, [1, 1])
    await nextTick()
    expect(api.counts.value).toEqual([1])
    expect(take()).toEqual(['copy <- main', `main multiply ${HIGHLIGHT_COLORS[0]} ${[P, 0, 2 * P, P]}`])
    api.removePattern(api.patterns.value[0].id)
    await nextTick()
    expect(take()).toEqual(['main <- copy'])
  })

  it('starts from the plain diagram when a colour changes, so tints do not add up', async () => {
    const { api, take } = setup()
    api.addPattern(2, 1, [1, 1])
    await nextTick()
    take()
    api.patterns.value[0].color = '#123456'
    await nextTick()
    expect(take()).toEqual(['main <- copy', `main multiply #123456 ${[P, 0, 2 * P, P]}`])
  })

  it('follows a new diagram at once and never paints the old one over it', async () => {
    const { api, grid, take } = setup()
    api.addPattern(2, 1, [1, 1])
    await nextTick()
    take()
    grid.value = field('110')
    expect(take()).toEqual(['copy <- main', `main multiply ${HIGHLIGHT_COLORS[0]} ${[0, 0, 2 * P, P]}`])
    grid.value = field('000')
    expect(take()).toEqual([])
    expect(api.counts.value).toEqual([0])
  })

  it('hides the highlight without forgetting the patterns', async () => {
    const { api, take } = setup()
    api.addPattern(2, 1, [1, 1])
    await nextTick()
    take()
    api.visible.value = false
    await nextTick()
    expect(take()).toEqual(['main <- copy'])
    expect(api.counts.value).toEqual([1])
    api.visible.value = true
    await nextTick()
    expect(take()).toHaveLength(2)
  })

  it('gives each new pattern a free colour and puts it first', () => {
    const { api } = setup()
    api.addPattern(1, 1, [1])
    api.addPattern(1, 1, [0])
    expect(api.patterns.value.map((p) => [p.cells[0], p.color])).toEqual([[0, HIGHLIGHT_COLORS[1]], [1, HIGHLIGHT_COLORS[0]]])
    api.removePattern(api.patterns.value[1].id)
    api.addPattern(1, 1, [1])
    expect(api.patterns.value[0].color).toBe(HIGHLIGHT_COLORS[0])
  })
})
