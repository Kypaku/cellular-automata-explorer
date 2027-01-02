// Bracket notation of the custom initial row (utils/caSeedPattern) and its way through the explorer and the link.
import { describe, expect, it } from 'vitest'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import { getConfig } from '../src/utils/caMath'
import { buildInitialRow } from '../src/utils/caRender'
import { seedToRow } from '../src/utils/caSeedDraw'
import { expandSeed, normalizeSeed } from '../src/utils/caSeedPattern'
import { encodeShareLink, parseShareLink, type ShareLinkState } from '../src/utils/caShareLink'

describe('expandSeed', () => {
  it.each([
    ['0110', 11, '0110'],
    ['(01)', 11, '01010101010'],
    ['(01*3)', 11, '010101'],
    ['1(01*2)1', 11, '101011'],
    ['(01*2)(1*3)0', 11, '01011110'],
    ['(01)110(01)', 11, '01011100101'],
    ['11(0)1', 11, '11000000001'],
    ['(01*2)11(10*2)', 11, '0101111010'],
  ])('%s on %i cells', (text, width, row) => {
    expect(expandSeed(text, width, 2)).toBe(row)
  })

  it('cuts at the row width, however large the count is', () => {
    expect(expandSeed('11(01*99999999999999999999)', 11, 2)).toBe('11010101010')
    expect(expandSeed('(01*50)(1)', 11, 2)).toBe('01010101010')
  })

  it('reads a bracket that is not closed yet, and drops empty ones', () => {
    expect(expandSeed('(01', 5, 2)).toBe('01010')
    expect(expandSeed('(01*', 5, 2)).toBe('01010')
    expect(expandSeed('(01*2', 5, 2)).toBe('0101')
    expect(expandSeed('(', 5, 2)).toBe('')
    expect(expandSeed('()(1*0)1', 5, 2)).toBe('1')
  })

  it('a row with a fill is always full', () => {
    for (let width = 1; width <= 40; width++) {
      for (const text of ['(011)', '(01)1(001)', '1(01)', '(1)0(01)1(011)']) {
        expect(expandSeed(text, width, 2)).toHaveLength(width)
      }
    }
  })
})

describe('normalizeSeed', () => {
  it('drops what means nothing in its place, and may be applied twice', () => {
    expect(normalizeSeed(' 1)2(0 1(*1x2)*1', 11, 2)).toBe('1(01*12)1')
    expect(normalizeSeed('(AZ*3)', 11, 36)).toBe('(az*3)')
    for (const text of ['((01)', '(*3)', '(01**2)', '1*2(0', '(01*3)5(2']) {
      const once = normalizeSeed(text, 11, 2)
      expect(normalizeSeed(once, 11, 2)).toBe(once)
    }
  })

  it('cuts plain digits at the width, but not the notation', () => {
    expect(normalizeSeed('1'.repeat(20), 11, 2)).toBe('1'.repeat(11))
    expect(normalizeSeed('(01)1101(01*20)', 11, 2)).toBe('(01)1101(01*20)')
  })
})

describe('the row in the explorer', () => {
  it('the renderer and the drawing mode build the same row', () => {
    for (const seed of ['(01*3)', '0(01*3)', '(01)', '(01)110(01)']) {
      expect(Array.from(seedToRow(seed, 11, 2))).toEqual(Array.from(buildInitialRow(11, getConfig(2), 2, 'custom', seed)))
    }
    expect(Array.from(seedToRow('(01*3)', 11, 2))).toEqual([0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0])
  })

  it('the text stays as typed, counts its cells and follows the width', () => {
    const ca = useCellularAutomaton()
    ca.applySeed('(01*10)')
    expect(ca.seedInputValue.value).toBe('(01*10)')
    expect(ca.seedStatusText.value).toBe(`20/${ca.W.value} cells, the row will be centered`)
    ca.applySeed('(01)')
    ca.onWidthNumberInput({ target: { value: '601' } } as unknown as Event)
    expect(expandSeed(ca.shareState.value.seed, ca.W.value, 2)).toHaveLength(601)
  })

  it('the link keeps the notation', () => {
    const ca = useCellularAutomaton()
    ca.setStateCount(3)
    ca.applySeed('(012)11(02*4)')
    const hash = encodeShareLink(ca.shareState.value)
    expect(hash).toContain('&seed=(012)11(02*4)&')
    const parsed = parseShareLink(hash)
    expect(parsed.kind).toBe('ok')
    const other = useCellularAutomaton()
    other.applyShareState((parsed as { state: ShareLinkState }).state)
    expect(other.seedInputValue.value).toBe('(012)11(02*4)')
    expect(encodeShareLink(other.shareState.value)).toBe(hash)
  })

  it('a link with broken notation is refused', () => {
    for (const seed of ['(02)', '((01))', '(01*x)', '01)', '01*3']) {
      expect(parseShareLink(`#v=1&s=2&m=local&r=110&init=custom&seed=${seed}`).kind).toBe('invalid')
    }
  })
})
