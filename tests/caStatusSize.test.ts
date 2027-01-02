import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useCaStatusText, type CaStatusTextDeps } from '../src/composables/useCaStatusText'
import { useCaSizeControls } from '../src/composables/useCaSizeControls'
import { stateColor } from '../src/constants/ca'
import { getConfig } from '../src/utils/caMath'

function makeStatus(overrides: Partial<CaStatusTextDeps> = {}) {
  const stateCount = ref(2)
  const deps: CaStatusTextDeps = {
    mode: ref('local'),
    stateCount,
    W: ref(11),
    ruleInputValue: ref(''),
    seedInputValue: ref(''),
    localRules: {},
    seedValues: {},
    totalisticCodes: { 2: 10, 3: 5 },
    activeConfig: () => getConfig(stateCount.value),
    currentLocalRule: () => '01',
    currentEmissionTable: () => [0, 1, 0],
    ...overrides,
  }
  return { deps, ...useCaStatusText(deps) }
}

function makeSize() {
  const H = ref(100)
  const W = ref(101)
  const noise = ref(0.1)
  const run = vi.fn()
  return { H, W, noise, run, ...useCaSizeControls({ H, W, noise, run }) }
}

// These handlers only read target.value; no browser or DOM dependency is needed.
const input = (value: string): Event => ({ target: { value } }) as unknown as Event

describe('useCaStatusText: rule and seed status', () => {
  it('starts with empty status and legend refs without changing inputs', () => {
    const s = makeStatus({ ruleInputValue: ref('invalid') })
    expect([s.ruleLabelText.value, s.ruleStatusText.value, s.seedLabelText.value, s.seedStatusText.value])
      .toEqual(['', '', '', ''])
    expect(s.legendItems.value).toEqual([])
    expect(s.keyText.value).toBe('neighbor sum map -> new state')
    expect(s.deps.ruleInputValue.value).toBe('invalid')
    expect(s.deps.localRules).toEqual({})
  })

  it.each([
    ['', '', '0/8 positions, the rest are treated as 0'],
    [' 1x02!1 ', '101', '3/8 positions, the rest are treated as 0'],
    ['10101010', '10101010', '8/8 positions filled'],
    ['11111111000', '11111111', '8/8 positions filled'],
    ['abc!?29', '', '0/8 positions, the rest are treated as 0'],
  ])('sanitizes rule %j and reports its filled positions', (raw, clean, status) => {
    const s = makeStatus({ ruleInputValue: ref(raw) })
    s.updateRuleStatus()
    expect(s.deps.ruleInputValue.value).toBe(clean)
    expect(s.deps.localRules[2]).toBe(clean)
    expect(s.ruleLabelText.value).toBe('Local rule: 8 digits from 0 to 1 in order 000..111')
    expect(s.ruleStatusText.value).toBe(status)
  })

  it('uses the latest state count and preserves rules and seeds for other state counts', () => {
    const s = makeStatus({ ruleInputValue: ref('101'), seedInputValue: ref('10') })
    s.updateRuleStatus()
    s.updateSeedStatus()
    s.deps.stateCount.value = 3
    s.deps.ruleInputValue.value = '2103'
    s.deps.seedInputValue.value = '21'
    s.updateRuleStatus()
    s.updateSeedStatus()
    expect(s.deps.localRules).toEqual({ 2: '101', 3: '210' })
    expect(s.deps.seedValues).toEqual({ 2: '10', 3: '21' })
    expect(s.ruleLabelText.value).toBe('Local rule: 27 digits from 0 to 2 in order 000..222')
    expect(s.ruleStatusText.value).toBe('3/27 positions, the rest are treated as 0')
    expect(s.seedLabelText.value).toBe('Initial row: digits 0-2; (01) repeats 01 to fill the row, (01*5) repeats it 5 times')
  })

  it('normalizes uppercase state digits for rules and seeds above base ten', () => {
    const s = makeStatus({ ruleInputValue: ref('A b C!9'), seedInputValue: ref('B A Z0') })
    s.deps.stateCount.value = 12
    s.updateRuleStatus()
    s.updateSeedStatus()
    expect(s.deps.ruleInputValue.value).toBe('ab9')
    expect(s.deps.seedValues[12]).toBe('ba0')
    expect(s.ruleLabelText.value).toBe('Local rule: 1728 digits from 0 to b in order 000..bbb')
    expect(s.ruleStatusText.value).toBe('3/1728 positions, the rest are treated as 0')
  })

  it('uses all temporal taps in the rule label and length', () => {
    const s = makeStatus({ activeConfig: () => getConfig(2, 3, 2), ruleInputValue: ref('1'.repeat(65)) })
    s.updateRuleStatus()
    expect(s.deps.localRules[2]).toBe('1'.repeat(64))
    expect(s.ruleLabelText.value).toBe('Local rule: 64 digits from 0 to 1 in order 000000..111111')
    expect(s.ruleStatusText.value).toBe('64/64 positions filled')
  })

  it.each(['', 'xyz!?29'])('reports the central-cell fallback for seed %j', (raw) => {
    const s = makeStatus({ seedInputValue: ref(raw) })
    s.updateSeedStatus()
    expect(s.deps.seedInputValue.value).toBe('')
    expect(s.deps.seedValues[2]).toBe('')
    expect(s.seedLabelText.value).toBe('Initial row: digits 0-1; (01) repeats 01 to fill the row, (01*5) repeats it 5 times')
    expect(s.seedStatusText.value).toBe('if left empty, "custom field" mode will use a single central cell')
  })

  it('sanitizes and clips seeds to the current width, updating the status after resize', () => {
    const s = makeStatus({ W: ref(13), seedInputValue: ref(' 10x1!'.repeat(6)) })
    s.updateSeedStatus()
    expect(s.deps.seedValues[2]).toBe('1011011011011')
    expect(s.seedStatusText.value).toBe('13/13 cells, the row will be centered')
    s.deps.W.value = 11
    s.updateSeedStatus()
    expect(s.deps.seedInputValue.value).toBe('10110110110')
    expect(s.deps.seedValues[2]).toBe('10110110110')
    expect(s.seedStatusText.value).toBe('11/11 cells, the row will be centered')
    s.deps.seedInputValue.value = '01'
    s.updateSeedStatus()
    expect(s.seedStatusText.value).toBe('2/11 cells, the row will be centered')
  })
})

describe('useCaStatusText: legends', () => {
  it('maps binary totalistic code digits in increasing sum order', () => {
    const s = makeStatus({ mode: ref('totalistic') })
    s.drawLegend(1)
    expect(s.keyText.value).toBe('neighbor sum map -> new state')
    expect(s.legendItems.value).toEqual([0, 1, 0, 1].map((digit, sum) => ({
      color: stateColor(digit), caption: `S=${sum}`,
    })))
  })

  it('uses the current state count to select the totalistic code', () => {
    const s = makeStatus({ mode: ref('totalistic') })
    s.deps.stateCount.value = 3
    s.drawLegend(1)
    expect(s.legendItems.value).toEqual([2, 1, 0, 0, 0, 0, 0].map((digit, sum) => ({
      color: stateColor(digit), caption: `S=${sum}`,
    })))
  })

  it('uses spatial neighborhood and temporal depth for the totalistic legend', () => {
    const s = makeStatus({
      mode: ref('totalistic'), activeConfig: () => getConfig(2, 5, 2), totalisticCodes: { 2: 1024 },
    })
    s.drawLegend(2)
    expect(s.keyText.value).toBe('neighbor sum map (over last 2 rows) -> new state')
    expect(s.legendItems.value).toHaveLength(11)
    expect(s.legendItems.value[0]).toEqual({ color: stateColor(0), caption: 'S=0' })
    expect(s.legendItems.value[10]).toEqual({ color: stateColor(1), caption: 'S=10' })
  })

  it('prefers the exact totalistic digit string for a code beyond safe integer precision', () => {
    const currentTotalisticRule = vi.fn(() => '1' + '0'.repeat(55) + '1')
    const s = makeStatus({
      mode: ref('totalistic'), activeConfig: () => getConfig(2, 7, 8),
      totalisticCodes: { 2: 0 }, currentTotalisticRule,
    })
    s.drawLegend(8)
    expect(currentTotalisticRule).toHaveBeenCalledTimes(1)
    expect(s.legendItems.value).toHaveLength(57)
    expect(s.legendItems.value[0]).toEqual({ color: stateColor(1), caption: 'S=0' })
    expect(s.legendItems.value[1]).toEqual({ color: stateColor(0), caption: 'S=1' })
    expect(s.legendItems.value[56]).toEqual({ color: stateColor(1), caption: 'S=56' })
  })

  it.each([undefined, ''])('falls back to the numeric code when the optional rule returns %j', (rule) => {
    const s = makeStatus({ mode: ref('totalistic'), currentTotalisticRule: () => rule })
    s.drawLegend(1)
    expect(s.legendItems.value.map((item) => item.color)).toEqual([0, 1, 0, 1].map(stateColor))
  })

  it('shows local neighborhoods in ascending order, treating unknown and absent digits as zero', () => {
    const s = makeStatus({ currentLocalRule: () => '1?1' })
    s.drawLegend(1)
    expect(s.keyText.value).toBe('local left-center-right map -> new state')
    expect(s.legendItems.value).toEqual([
      ['000', 1], ['001', 0], ['010', 1], ['011', 0],
      ['100', 0], ['101', 0], ['110', 0], ['111', 0],
    ].map(([pattern, digit]) => ({ color: stateColor(Number(digit)), caption: `${pattern}->${digit}` })))
  })

  it('labels multi-row local rules with their tap count and depth', () => {
    const s = makeStatus({ activeConfig: () => getConfig(2, 3, 2), currentLocalRule: () => '' })
    s.drawLegend(2)
    expect(s.keyText.value).toBe('local map of 6 cells (over last 2 rows) -> new state')
    expect(s.legendItems.value).toHaveLength(64)
    expect(s.legendItems.value[63]).toEqual({ color: stateColor(0), caption: '111111->0' })
  })

  // Был баг (нашёл Codex, cx006): local, neighborhood=5, depth=1 подписывалось
  // как "local left-center-right map -> new state" — три клетки вместо пяти.
  it('describes all five cells of a single-row local neighborhood', () => {
    const s = makeStatus({ activeConfig: () => getConfig(2, 5, 1) })
    s.drawLegend(1)
    expect(s.keyText.value).toContain('5 cells')
  })

  it.each([4, 5])('caps the local legend at 4096 entries for depth %i', (depth) => {
    const s = makeStatus({ activeConfig: () => getConfig(2, 3, depth), currentLocalRule: () => '1' })
    s.drawLegend(depth)
    expect(s.legendItems.value).toHaveLength(4096)
    expect(s.legendItems.value[0]).toEqual({ color: stateColor(1), caption: `${'0'.repeat(3 * depth)}->1` })
    expect(s.legendItems.value[4095]).toEqual({
      color: stateColor(0), caption: `${'1'.repeat(12).padStart(3 * depth, '0')}->0`,
    })
  })

  it('uses alphabetic state digits in local legends', () => {
    const s = makeStatus({ currentLocalRule: () => 'A' })
    s.deps.stateCount.value = 11
    s.drawLegend(1)
    expect(s.legendItems.value).toHaveLength(1331)
    expect(s.legendItems.value[0]).toEqual({ color: stateColor(10), caption: '000->a' })
    expect(s.legendItems.value[1330]).toEqual({ color: stateColor(0), caption: 'aaa->0' })
  })

  it('maps each live parent to L/C/R outputs, omitting the dead parent', () => {
    const s = makeStatus({ mode: ref('descendants'), currentEmissionTable: () => [2, 0, 1, 0, 2, 1] })
    s.deps.stateCount.value = 3
    s.drawLegend(1)
    expect(s.keyText.value).toBe('descendants: live parent state -> (L,C,R) children, collisions merged by the collision rule')
    expect(s.legendItems.value).toEqual([
      { color: stateColor(2), caption: '1L->2' },
      { color: stateColor(0), caption: '1C->0' },
      { color: stateColor(1), caption: '1R->1' },
      { color: stateColor(0), caption: '2L->0' },
      { color: stateColor(2), caption: '2C->2' },
      { color: stateColor(1), caption: '2R->1' },
    ])
  })

  it('uses alphabetic parent and child digits in descendants legends', () => {
    const s = makeStatus({ mode: ref('descendants'), currentEmissionTable: () => Array(30).fill(10) })
    s.deps.stateCount.value = 11
    s.drawLegend(1)
    expect(s.legendItems.value).toHaveLength(30)
    expect(s.legendItems.value.slice(-3)).toEqual(['L', 'C', 'R'].map((slot) => ({
      color: stateColor(10), caption: `a${slot}->a`,
    })))
  })

  it('replaces legends on redraw and calls only the provider for the selected mode', () => {
    const currentLocalRule = vi.fn(() => '1')
    const currentEmissionTable = vi.fn(() => [1, 0, 1])
    const currentTotalisticRule = vi.fn(() => undefined)
    const s = makeStatus({ currentLocalRule, currentEmissionTable, currentTotalisticRule })
    s.drawLegend(1)
    const previous = s.legendItems.value
    expect(currentLocalRule).toHaveBeenCalledTimes(1)
    expect(currentEmissionTable).not.toHaveBeenCalled()
    expect(currentTotalisticRule).not.toHaveBeenCalled()
    s.deps.mode.value = 'descendants'
    s.drawLegend(1)
    expect(s.legendItems.value).toHaveLength(3)
    expect(s.legendItems.value).not.toBe(previous)
    expect(previous).toHaveLength(8)
    expect(currentEmissionTable).toHaveBeenCalledTimes(1)
    s.deps.mode.value = 'totalistic'
    s.drawLegend(1)
    expect(s.legendItems.value).toHaveLength(4)
    expect(s.keyText.value).toBe('neighbor sum map -> new state')
    expect(currentTotalisticRule).toHaveBeenCalledTimes(1)
    expect(currentLocalRule).toHaveBeenCalledTimes(1)
    expect(currentEmissionTable).toHaveBeenCalledTimes(1)
  })
})

describe('useCaSizeControls', () => {
  it('derives status text reactively without running a render', () => {
    const s = makeSize()
    expect(s.heightStatusText.value).toBe('100 rows')
    expect(s.widthStatusText.value).toBe('101 cells per row')
    expect(s.noiseStatusText.value).toBe('0.1% of cells on each step get a random value against the rule')
    s.H.value = 40
    s.W.value = 11
    s.noise.value = 0
    expect(s.heightStatusText.value).toBe('40 rows')
    expect(s.widthStatusText.value).toBe('11 cells per row')
    expect(s.noiseStatusText.value).toBe('the rule is applied with no random deviations')
    s.noise.value = 0.001
    expect(s.noiseStatusText.value).toBe('0.001% of cells on each step get a random value against the rule')
    expect(s.run).not.toHaveBeenCalled()
  })

  const dimensions = [
    ['onHeightSliderInput', 'H', 40], ['onHeightNumberInput', 'H', 40],
    ['onWidthSliderInput', 'W', 11], ['onWidthNumberInput', 'W', 11],
  ] as const

  describe.each(dimensions)('%s', (handler, dimension, minimum) => {
    it('clamps below the minimum, accepts the boundary, and has no upper cap', () => {
      const s = makeSize()
      for (const [raw, expected] of [['-20', minimum], ['0', minimum], [String(minimum), minimum], ['100000', 100000]] as const) {
        s[handler](input(raw))
        expect(s[dimension].value).toBe(expected)
      }
      expect(s.run).toHaveBeenCalledTimes(4)
      expect(s[dimension === 'H' ? 'W' : 'H'].value).toBe(dimension === 'H' ? 101 : 100)
      expect(s.noise.value).toBe(0.1)
    })

    it('truncates decimal inputs instead of rounding to the nearest integer', () => {
      const s = makeSize()
      s.run.mockImplementation(() => expect(s[dimension].value).toBe(72))
      s[handler](input('72.9'))
      expect(s[dimension].value).toBe(72)
      expect(s.run).toHaveBeenCalledTimes(1)
    })

    it('parses decimal prefixes and ignores inputs that parse as NaN', () => {
      const s = makeSize()
      s[handler](input('  +75px'))
      expect(s[dimension].value).toBe(75)
      for (const raw of ['garbage', 'NaN', 'Infinity', '   ']) {
        s[handler](input(raw))
        expect(s[dimension].value).toBe(75)
      }
      expect(s.run).toHaveBeenCalledTimes(5)
    })

    it('keeps the value for empty input and only skips rendering for number fields', () => {
      const s = makeSize()
      const previous = s[dimension].value
      s[handler](input(''))
      expect(s[dimension].value).toBe(previous)
      expect(s.run).toHaveBeenCalledTimes(handler.includes('Number') ? 0 : 1)
    })
  })

  describe.each(['onNoiseSliderInput', 'onNoiseNumberInput'] as const)('%s', (handler) => {
    it.each([['-0.3', 0], ['0', 0], ['0.001', 0.001], ['0.1234', 0.1234], ['1', 1], ['5', 1]])(
      'clamps %s to %s without integer rounding', (raw, expected) => {
        const s = makeSize()
        s.run.mockImplementation(() => expect(s.noise.value).toBe(expected))
        s[handler](input(String(raw)))
        expect(s.noise.value).toBe(expected)
        expect(s.H.value).toBe(100)
        expect(s.W.value).toBe(101)
        expect(s.run).toHaveBeenCalledTimes(1)
      },
    )

    it('parses fractional prefixes and scientific notation', () => {
      const s = makeSize()
      s[handler](input(' 0.25%'))
      expect(s.noise.value).toBe(0.25)
      s[handler](input('1e-3'))
      expect(s.noise.value).toBe(0.001)
      expect(s.run).toHaveBeenCalledTimes(2)
    })

    it('ignores NaN inputs but still runs, while empty number inputs do not run', () => {
      const s = makeSize()
      for (const raw of ['garbage', 'NaN', '   ', '']) s[handler](input(raw))
      expect(s.noise.value).toBe(0.1)
      expect(s.run).toHaveBeenCalledTimes(handler.includes('Number') ? 3 : 4)
    })
  })

  it.each([-1, 0, 0.001, 0.01, 0.1, 1, 2, Infinity, -Infinity, NaN])('applies noise preset %s and runs once', (value) => {
    const s = makeSize()
    s.onNoisePreset(value)
    const expected = Number.isNaN(value) ? 0.1 : value < 0 ? 0 : value > 1 ? 1 : value
    expect(s.noise.value).toBe(expected)
    expect(s.run).toHaveBeenCalledTimes(1)
    expect(s.H.value).toBe(100)
    expect(s.W.value).toBe(101)
  })
})

describe('useCaStatusText: digit alphabet past 9', () => {
  it('names the highest state by its symbol (0-9, a-z), not its number', () => {
    const s = makeStatus()
    s.deps.stateCount.value = 12
    s.updateSeedStatus()
    expect(s.seedLabelText.value).toBe('Initial row: digits 0-b; (01) repeats 01 to fill the row, (01*5) repeats it 5 times')
  })
})
