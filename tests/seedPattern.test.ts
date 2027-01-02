// Repeating patterns in the custom initial row (utils/caSeedPattern) and the controls that write them.
import { describe, expect, it } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import InitControls from '../src/components/ca/InitControls.vue'
import { clearedSeed } from '../src/utils/caSeedDraw'
import { appendPattern, fillWithPattern } from '../src/utils/caSeedPattern'

describe('fillWithPattern', () => {
  it('repeats the pattern over the whole row and cuts the last copy', () => {
    expect(fillWithPattern('01', 6)).toBe('010101')
    expect(fillWithPattern('011', 7)).toBe('0110110')
    expect(fillWithPattern('012345', 4)).toBe('0123')
    expect(fillWithPattern('1', 401)).toBe('1'.repeat(401))
  })

  it('gives nothing for an empty pattern or row', () => {
    expect(fillWithPattern('', 10)).toBe('')
    expect(fillWithPattern('01', 0)).toBe('')
    expect(fillWithPattern('01', NaN)).toBe('')
  })
})

describe('appendPattern', () => {
  it('appends the copies, so different patterns can follow each other', () => {
    const first = appendPattern('', '01', 3, 21)
    expect(first).toBe('010101')
    expect(appendPattern(first, '110', 2, 21)).toBe('010101110110')
  })

  it('stops at the row width, however large the count is', () => {
    expect(appendPattern('111', '01', 1e12, 8)).toBe('11101010')
    expect(appendPattern('11111', '01', 3, 5)).toBe('11111')
  })

  it('starts anew after "clear", but keeps typed background cells', () => {
    expect(appendPattern(clearedSeed(21), '01', 2, 21)).toBe('0101')
    expect(appendPattern(clearedSeed(20), '01', 2, 20)).toBe('0101')
    expect(appendPattern('000', '1', 2, 21)).toBe('00011')
  })

  it('leaves the row alone without a pattern or a count', () => {
    expect(appendPattern('101', '', 5, 21)).toBe('101')
    expect(appendPattern('101', '01', 0, 21)).toBe('101')
    expect(appendPattern('0', '01', NaN, 21)).toBe('0')
  })
})

describe('InitControls', () => {
  const render = (props: Record<string, unknown>) =>
    renderToString(createSSRApp({ render: () => h(InitControls, {
      init: 'custom', seedLabelText: 'Initial row', seedInputValue: '', seedStatusText: '', seedPlaceholder: '',
      drawMode: false, drawState: 1, colors: ['#000', '#fff'], height: 100, heightStatusText: '', width: 401,
      widthStatusText: '', noise: 0, noiseStatusText: '', ...props,
    }) }))

  it('offers the pattern only for the custom field and says whether it fits the row', async () => {
    expect(await render({ init: 'single' })).not.toContain('Repeat pattern')
    expect(await render({})).toContain('401 cells is not a multiple of 2')
    expect(await render({ width: 400 })).toContain('fits the row exactly 200 times')
  })
})
