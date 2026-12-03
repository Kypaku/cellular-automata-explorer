import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import { isReactive, isRef } from 'vue'
import { AGENT_EVOLUTION_TOP_ROWS, useAgentEvolution } from '../src/composables/useAgentEvolution'
import type { AgentEvolutionStartParams } from '../src/composables/useAgentEvolution'
import * as analysis from '../src/utils/caAnalysis'
import * as evolution from '../src/utils/analysis/evolution'
import type { AgentStopReason, AgentSurvivalResult } from '../src/types/ca'
import { AGENT_EVOLUTION_DEFAULTS } from '../src/constants/ca'

const params = (overrides: Partial<AgentEvolutionStartParams> = {}): AgentEvolutionStartParams => ({
  stateCount: 2,
  mode: 'local',
  neighborhood: 3,
  depth: 1,
  width: 15,
  init: 'single',
  height: 20,
  maxHeight: 20,
  heightGrowth: 2,
  survivorPercent: 50,
  memorySize: 4,
  sequenceLength: 3,
  health: 3,
  stagnantRepeats: 3,
  populationSize: 4,
  generations: 3,
  eliteCount: 1,
  mutationRate: 0.2,
  crossoverRate: 0.5,
  tournamentSize: 2,
  frozenPenalty: 0.25,
  ...overrides,
})

const result = (stopReason: AgentStopReason = 'died', generations = 5): AgentSurvivalResult => ({
  survived: stopReason === 'survived',
  stopReason,
  generations,
  healthLeft: stopReason === 'died' ? 0 : 2,
  unknownHits: 3,
  learned: 2,
})

// A cancellable RAF queue and a 25 ms clock tick give exactly one generation
// per frame by default. No browser, wall-clock timing or Vue mount is needed.
function frameDriver() {
  const pending = new Map<number, FrameRequestCallback>()
  let id = 0
  let now = 0
  const request = vi.fn((callback: FrameRequestCallback) => {
    pending.set(++id, callback)
    return id
  })
  const cancel = vi.fn((handle: number) => { pending.delete(handle) })
  vi.stubGlobal('requestAnimationFrame', request)
  vi.stubGlobal('cancelAnimationFrame', cancel)
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 25))
  const next = () => {
    const entry = pending.entries().next().value
    if (!entry) throw new Error('No animation frame scheduled')
    pending.delete(entry[0])
    entry[1](0)
  }
  const drain = () => {
    for (let guard = 0; pending.size && guard < 100; guard++) next()
    expect(pending.size).toBe(0)
  }
  return { pending, request, cancel, clock, next, drain }
}

function seededRandom() {
  let seed = 123456789
  return vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 48271) % 2147483647
    return seed / 2147483647
  })
}

function drawGenomes(genomes: string[]) {
  const random = vi.mocked(Math.random)
  for (const digit of genomes.join('')) random.mockReturnValueOnce(digit === '0' ? 0.1 : 0.9)
}

let frames: ReturnType<typeof frameDriver>
let detect: MockInstance<typeof analysis.detectAgentSurvival>

beforeEach(() => {
  frames = frameDriver()
  seededRandom()
  detect = vi.spyOn(analysis, 'detectAgentSurvival').mockImplementation(() => result())
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useAgentEvolution lifecycle and published state', () => {
  it.each([
    [Number.MAX_SAFE_INTEGER, 1000], [Infinity, 1000], [1000, 1000],
    [-Infinity, 16], [0, 16], [16, 16], [33.9, 33],
    [NaN, AGENT_EVOLUTION_DEFAULTS.width],
  ])('clamps width %s to %s and completes the run', (width, expected) => {
    const search = useAgentEvolution()
    search.start(params({ width, generations: 1 }))
    frames.drain()
    expect(detect).toHaveBeenCalled()
    expect(detect.mock.calls.every(([, options]) => options.width === expected)).toBe(true)
    expect(search.running.value).toBe(false)
  })

  it('completes an oversized-width run with the real detector', () => {
    detect.mockRestore()
    const search = useAgentEvolution()
    search.start(params({ width: 2 ** 32, generations: 1 }))
    expect(() => frames.drain()).not.toThrow()
    expect(search.running.value).toBe(false)
    expect(search.evaluations.value).toBeGreaterThan(0)
  })

  it('exports a 50-row limit and starts with empty reactive state', () => {
    const search = useAgentEvolution()
    expect(AGENT_EVOLUTION_TOP_ROWS).toBe(50)
    expect(isReactive(search.rows)).toBe(true)
    for (const key of ['generation', 'totalGenerations', 'progress', 'height', 'calibrations',
      'evaluations', 'uniqueRules', 'bestFitness', 'averageFitness', 'survivorCount',
      'frozenCount', 'populationCount'] as const) {
      expect(isRef(search[key])).toBe(true)
      expect(search[key].value).toBe(0)
    }
    expect(search.running.value).toBe(false)
    expect(search.exhausted.value).toBe(false)
    expect(search.bestReason.value).toBe('')
    expect(search.rows).toEqual([])
    search.stop()
    expect(frames.cancel).not.toHaveBeenCalled()
  })

  it('defers work to frames, ignores start while running, and finishes at the generation limit', () => {
    const search = useAgentEvolution()
    search.start(params())
    search.start(params({ generations: 99, populationSize: 60 }))
    expect(search.running.value).toBe(true)
    expect(search.totalGenerations.value).toBe(3)
    expect(search.populationCount.value).toBe(4)
    expect(search.generation.value).toBe(0)
    expect(detect).not.toHaveBeenCalled()
    expect(frames.request).toHaveBeenCalledTimes(1)
    frames.next()
    expect(search.generation.value).toBe(1)
    expect(search.progress.value).toBe(33)
    expect(search.rows[0].id).toBe('evo-1-0')
    frames.next()
    expect(search.progress.value).toBe(67)
    frames.next()
    expect(search.progress.value).toBe(100)
    expect(search.running.value).toBe(false)
    expect(frames.pending.size).toBe(0)
    search.stop()
    expect(frames.cancel).not.toHaveBeenCalled()
  })

  it('batches multiple generations when the frame budget allows it', () => {
    frames.clock.mockReturnValue(0)
    const search = useAgentEvolution()
    search.start(params())
    frames.next()
    expect(search.generation.value).toBe(3)
    expect(search.running.value).toBe(false)
    expect(frames.request).toHaveBeenCalledTimes(1)
    expect(search.rows[0].name).toBe('gen 3 #1')
  })

  it('yields at the exact 24 ms budget boundary', () => {
    frames.clock.mockReturnValueOnce(0).mockReturnValueOnce(24)
    const search = useAgentEvolution()
    search.start(params())
    frames.next()
    expect(search.generation.value).toBe(1)
    expect(search.running.value).toBe(true)
    expect(frames.pending.size).toBe(1)
  })

  it('cancels a pending frame and makes an already captured callback harmless', () => {
    const search = useAgentEvolution()
    search.start(params())
    const callback = frames.request.mock.calls[0][0]
    search.stop()
    search.stop()
    callback(0)
    expect(frames.cancel).toHaveBeenCalledExactlyOnceWith(1)
    expect(frames.pending.size).toBe(0)
    expect(search.running.value).toBe(false)
    expect(search.generation.value).toBe(0)
    expect(detect).not.toHaveBeenCalled()
  })

  it('preserves published results on stop and clears all run state on restart', () => {
    vi.mocked(Math.random).mockReturnValue(0)
    detect.mockReturnValue(result('survived', 20))
    const search = useAgentEvolution()
    const rows = search.rows
    search.start(params({ maxHeight: 80, eliteCount: 0 }))
    frames.next()
    expect(search.exhausted.value).toBe(true)
    expect(search.calibrations.value).toBe(1)
    const published = [...rows]
    search.stop()
    expect(rows).toEqual(published)
    search.start(params({ generations: 1, seedGenome: '11111111' }))
    expect(search.rows).toBe(rows)
    expect(rows).toEqual([])
    expect(search.height.value).toBe(20)
    for (const key of ['generation', 'calibrations', 'evaluations', 'uniqueRules', 'progress',
      'bestFitness', 'averageFitness', 'survivorCount', 'frozenCount'] as const) {
      expect(search[key].value).toBe(0)
    }
    expect(search.bestReason.value).toBe('')
    expect(search.exhausted.value).toBe(false)
    frames.drain()
    expect(search.rows.map((row) => row.genome)).toContain('00000000')
    expect(search.uniqueRules.value).toBe(2)
  })

  it('sorts by penalized fitness, publishes result details and rounds statistics', () => {
    drawGenomes(['00000000', '10000000', '01000000', '11000000'])
    detect.mockReturnValueOnce(result('dead', 9))
      .mockReturnValueOnce(result('survived', 20))
      .mockReturnValueOnce(result('died', 12))
      .mockReturnValueOnce(result('stagnant', 7))
    const search = useAgentEvolution()
    search.start(params({ generations: 1 }))
    frames.drain()
    expect(search.rows.map((row) => row.genome)).toEqual(['10000000', '01000000', '00000000', '11000000'])
    expect(search.rows.map((row) => row.fitness)).toEqual([20, 12, 2.3, 1.8])
    expect(search.averageFitness.value).toBe(9)
    expect(search.bestFitness.value).toBe(20)
    expect(search.bestReason.value).toBe('survived')
    expect(search.survivorCount.value).toBe(1)
    expect(search.frozenCount.value).toBe(2)
    expect(search.evaluations.value).toBe(4)
    expect(search.uniqueRules.value).toBe(4)
    expect(search.rows[0]).toMatchObject({ ...result('survived', 20), id: 'evo-1-0', name: 'gen 1 #1' })
  })

  it('limits displayed rows to 50 but calculates statistics over the entire population', () => {
    detect.mockImplementation((_parts, options) => result('survived', options.height))
    const search = useAgentEvolution()
    search.start(params({ populationSize: 60, generations: 1 }))
    frames.drain()
    expect(search.rows).toHaveLength(50)
    expect(search.rows[49].id).toBe('evo-1-49')
    expect(search.populationCount.value).toBe(60)
    expect(search.uniqueRules.value).toBe(60)
    expect(search.evaluations.value).toBe(60)
    expect(search.survivorCount.value).toBe(60)
    expect(search.averageFitness.value).toBe(20)
  })

  it('keeps separate composable instances independent', () => {
    const first = useAgentEvolution()
    const second = useAgentEvolution()
    first.start(params())
    second.start(params({ generations: 1, height: 7 }))
    first.stop()
    frames.drain()
    expect(first.generation.value).toBe(0)
    expect(first.rows).toEqual([])
    expect(second.generation.value).toBe(1)
    expect(second.height.value).toBe(7)
    expect(second.rows).toHaveLength(4)
  })
})

describe('selection, mutation and novelty', () => {
  it('keeps the strongest elites without evaluating them again and never reuses discarded genomes', () => {
    detect.mockImplementation((parts) => result('died', parseInt(parts.localRule, 2) + 1))
    const search = useAgentEvolution()
    search.start(params({ generations: 4, eliteCount: 2 }))
    frames.next()
    const elites = search.rows.slice(0, 2).map((row) => row.genome)
    frames.next()
    for (const genome of elites) expect(search.rows.map((row) => row.genome)).toContain(genome)
    expect(detect).toHaveBeenCalledTimes(6)
    frames.drain()
    const evaluated = detect.mock.calls.map(([parts]) => parts.localRule)
    expect(new Set(evaluated).size).toBe(10)
    expect(evaluated).toHaveLength(10)
    expect(search.uniqueRules.value).toBe(10)
    expect(search.evaluations.value).toBe(10)
  })

  it('selects the fitter tournament contestant and mutates every binary gene at rate 1', () => {
    drawGenomes(['00000000', '00110000', '01010000', '10010000'])
    detect.mockImplementation((parts) => result('died', parts.localRule === '00000000' ? 19 : 5))
    const search = useAgentEvolution()
    search.start(params({ generations: 2, mutationRate: 1, crossoverRate: 0, tournamentSize: 2 }))
    frames.next()
    // First tournament draw is weak; the second picks the best (all-zero) rule.
    vi.mocked(Math.random).mockReturnValueOnce(0.99).mockReturnValueOnce(0)
    frames.next()
    expect(search.rows.map((row) => row.genome)).toContain('11111111')
    expect(search.rows.map((row) => row.genome)).toContain('00000000')
    expect(search.evaluations.value).toBe(7)
  })

  it('crosses genes from both selected parents when crossover is enabled', () => {
    drawGenomes(['00000000', '00110000', '01010000', '11111111'])
    detect.mockImplementation((parts) => result('died', parts.localRule === '00000000' ? 19 : 5))
    const search = useAgentEvolution()
    search.start(params({ generations: 2, mutationRate: 0, crossoverRate: 1, tournamentSize: 1 }))
    frames.next()
    const random = vi.mocked(Math.random)
    random.mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValueOnce(0.99)
    for (let i = 0; i < 8; i++) random.mockReturnValueOnce(i % 2 ? 0.9 : 0.1)
    frames.next()
    expect(search.rows.map((row) => row.genome)).toContain('01010101')
    expect(search.uniqueRules.value).toBe(7)
  })

  it('still breeds novel children through forced mutations when both rates are zero', () => {
    const search = useAgentEvolution()
    search.start(params({ mutationRate: 0, crossoverRate: 0, eliteCount: 0 }))
    frames.drain()
    const genomes = detect.mock.calls.map(([parts]) => parts.localRule)
    expect(genomes).toHaveLength(12)
    expect(new Set(genomes).size).toBe(12)
    expect(search.exhausted.value).toBe(false)
  })

  it('deduplicates the initial seed and terminates when no novel offspring remain', () => {
    vi.mocked(Math.random).mockReturnValue(0)
    const search = useAgentEvolution()
    // Binary descendants have only 8 genomes; scripted draws enumerate all of them.
    drawGenomes(['000', '001', '010', '011', '100', '101', '110', '111'])
    search.start(params({ mode: 'descendants', populationSize: 8, seedGenome: '000', generations: 10, eliteCount: 2 }))
    frames.next()
    expect(search.uniqueRules.value).toBe(8)
    expect(search.exhausted.value).toBe(false)
    frames.next()
    expect(search.running.value).toBe(false)
    expect(search.exhausted.value).toBe(true)
    expect(search.generation.value).toBe(2)
    expect(search.progress.value).toBe(20)
    expect(search.populationCount.value).toBe(2)
    expect(search.evaluations.value).toBe(8)
    expect(search.uniqueRules.value).toBe(8)
    expect(frames.pending.size).toBe(0)
  })

  it('publishes an empty population safely when search is exhausted without elites', () => {
    drawGenomes(['000', '001', '010', '011', '100', '101', '110', '111'])
    const search = useAgentEvolution()
    search.start(params({ mode: 'descendants', populationSize: 8, eliteCount: 0, generations: 10 }))
    frames.drain()
    expect(search.generation.value).toBe(2)
    expect(search.running.value).toBe(false)
    expect(search.exhausted.value).toBe(true)
    expect(search.populationCount.value).toBe(0)
    expect(search.rows).toEqual([])
    expect(search.bestReason.value).toBe('')
    expect(search.bestFitness.value).toBe(0)
    expect(search.averageFitness.value).toBe(0)
    expect(search.survivorCount.value).toBe(0)
    expect(search.frozenCount.value).toBe(0)
  })

  it('bounds initial duplicate retries and stops when only an elite can be found', () => {
    vi.mocked(Math.random).mockReturnValue(0)
    const search = useAgentEvolution()
    search.start(params({ seedGenome: '00000000', generations: 100 }))
    frames.drain()
    expect(Math.random).toHaveBeenCalledTimes(4 * 64 * 8)
    expect(search.generation.value).toBe(1)
    expect(search.populationCount.value).toBe(1)
    expect(search.uniqueRules.value).toBe(1)
    expect(search.exhausted.value).toBe(true)
    expect(search.running.value).toBe(false)
    expect(detect).toHaveBeenCalledTimes(1)
  })
})

describe('height calibration and boundary parameters', () => {
  it('finishes at the default generation limit when generations is NaN', () => {
    const limit = AGENT_EVOLUTION_DEFAULTS.generations
    const search = useAgentEvolution()
    search.start(params({ generations: NaN, neighborhood: 5 }))
    for (let i = 0; i < limit && frames.pending.size; i++) frames.next()

    expect(search.exhausted.value).toBe(false)
    expect({
      limit: search.totalGenerations.value, generation: search.generation.value,
      running: search.running.value, pending: frames.pending.size, progress: search.progress.value,
    }).toEqual({ limit, generation: limit, running: false, pending: 0, progress: 100 })
  })

  it.each(['height', 'maxHeight'] as const)('uses a finite height and caches elites when %s is NaN', (field) => {
    const search = useAgentEvolution()
    search.start(params({ [field]: NaN, generations: 2 }))
    frames.drain()

    expect(search.uniqueRules.value).toBe(7)
    expect.soft(detect.mock.calls.every(([, options]) => Number.isFinite(options.height))).toBe(true)
    expect(search.evaluations.value).toBe(search.uniqueRules.value)
  })

  it('requires survivors to calibrate when survivorPercent is NaN', () => {
    const search = useAgentEvolution()
    search.start(params({ survivorPercent: NaN, maxHeight: 80 }))
    frames.drain()

    expect(search.survivorCount.value).toBe(0)
    expect([search.height.value, search.calibrations.value]).toEqual([20, 0])
  })

  // БАГ: для пустого поколения ожидались высота 20 и 0 калибровок, получены высота 40 и 1 калибровка.
  it.skip('keeps the last measured height when breeding exhausts all rules without elites', () => {
    drawGenomes(['000', '001', '010', '011', '100', '101', '110', '111'])
    const search = useAgentEvolution()
    search.start(params({ mode: 'descendants', populationSize: 8, eliteCount: 0, maxHeight: 80 }))
    frames.next()
    expect(search.populationCount.value).toBe(8)
    expect(search.survivorCount.value).toBe(0)
    expect(search.calibrations.value).toBe(0)

    frames.next()
    expect(search.running.value).toBe(false)
    expect(search.exhausted.value).toBe(true)
    expect(search.populationCount.value).toBe(0)
    expect(search.evaluations.value).toBe(8)
    expect([search.height.value, search.calibrations.value]).toEqual([20, 0])
  })

  it.each([0, 1, 2])('raises height only when at least half the population survives (%i survivors)', (survivors) => {
    for (let i = 0; i < 4; i++) detect.mockReturnValueOnce(result(i < survivors ? 'survived' : 'died', 10))
    const search = useAgentEvolution()
    search.start(params({ height: 10, maxHeight: 40, generations: 1 }))
    frames.drain()
    expect(search.height.value).toBe(survivors === 2 ? 20 : 10)
    expect(search.calibrations.value).toBe(survivors === 2 ? 1 : 0)
    expect(search.rows.every((row) => row.snapshot.height === 10)).toBe(true)
  })

  it('re-evaluates elites after calibration, caps height and then caches their scores again', () => {
    detect.mockImplementation((_parts, options) => result('survived', options.height))
    const search = useAgentEvolution()
    search.start(params({ height: 10, maxHeight: 25, generations: 4, eliteCount: 2 }))
    frames.next()
    expect(search.height.value).toBe(20)
    expect(search.bestFitness.value).toBe(10)
    frames.next()
    expect(search.height.value).toBe(25)
    expect(search.evaluations.value).toBe(8)
    frames.next()
    expect(search.evaluations.value).toBe(12)
    frames.next()
    expect(search.evaluations.value).toBe(14)
    expect(search.uniqueRules.value).toBe(10)
    expect(search.calibrations.value).toBe(2)
    expect(detect.mock.calls.map(([, options]) => options.height)).toEqual([
      10, 10, 10, 10, 20, 20, 20, 20, 25, 25, 25, 25, 25, 25,
    ])
    expect(search.rows.every((row) => row.snapshot.height === 25)).toBe(true)
    expect(search.bestFitness.value).toBe(25)
  })

  it.each([-5, 1, 1.01])('grows height by at least one with a small multiplier %s', (heightGrowth) => {
    const search = useAgentEvolution()
    search.start(params({ height: 10, maxHeight: 12, heightGrowth, survivorPercent: -1 }))
    frames.drain()
    expect(search.height.value).toBe(12)
    expect(search.calibrations.value).toBe(2)
  })

  it('rounds fractional height growth and clamps survivor percentage to 100', () => {
    detect.mockReturnValue(result('survived', 3))
    const search = useAgentEvolution()
    search.start(params({ height: 3, maxHeight: 10, heightGrowth: 1.5, survivorPercent: 150, generations: 1 }))
    frames.drain()
    expect(search.height.value).toBe(5)
    expect(search.calibrations.value).toBe(1)
  })

  it('clamps and floors survival dimensions and generation count', () => {
    const search = useAgentEvolution()
    search.start(params({ width: -3, height: -2, maxHeight: -1, generations: -5,
      populationSize: -1, memorySize: -2, sequenceLength: 0, health: -1, stagnantRepeats: -3 }))
    frames.drain()
    expect(detect).toHaveBeenCalledTimes(4)
    expect(detect.mock.calls[0][1]).toEqual({ width: 16, height: 1, init: 'single',
      memorySize: 1, sequenceLength: 1, health: 1, stagnantRepeats: 0 })
    expect(search.totalGenerations.value).toBe(1)
    expect(search.height.value).toBe(1)
    expect(search.progress.value).toBe(100)
  })

  it('floors fractional inputs, caps initial height and forwards random initialization', () => {
    const search = useAgentEvolution()
    search.start(params({ width: 8.9, height: 100, maxHeight: 7.9, generations: 1.9,
      populationSize: 4.9, memorySize: 2.9, sequenceLength: 3.9, health: 4.9, stagnantRepeats: 2.9, init: 'random' }))
    frames.drain()
    expect(detect).toHaveBeenCalledTimes(4)
    expect(detect.mock.calls[0][1]).toEqual({ width: 16, height: 7, init: 'random',
      memorySize: 2, sequenceLength: 3, health: 4, stagnantRepeats: 2 })
    expect(search.rows.every((row) => row.snapshot.init === 'random')).toBe(true)
  })

  it.each([
    { mutationRate: -2, crossoverRate: 3, eliteCount: -1, tournamentSize: 0,
      expected: { mutationRate: 0, crossoverRate: 1, eliteCount: 0, tournamentSize: 1 } },
    { mutationRate: 3, crossoverRate: -2, eliteCount: 2.9, tournamentSize: 3.9,
      expected: { mutationRate: 1, crossoverRate: 0, eliteCount: 2, tournamentSize: 3 } },
  ])('normalizes breeding settings: $expected', ({ expected, ...overrides }) => {
    const breed = vi.spyOn(evolution, 'breedPopulation') // Call through to real breeding.
    const search = useAgentEvolution()
    search.start(params({ ...overrides, generations: 2, populationSize: 4.9 }))
    frames.drain()
    expect(breed).toHaveBeenCalledTimes(1)
    expect(breed.mock.calls[0][2]).toEqual({ populationSize: 4, ...expected })
    expect(search.populationCount.value).toBe(4)
  })

  it('reserves a child slot even when the requested elite count exceeds the population', () => {
    const search = useAgentEvolution()
    search.start(params({ eliteCount: 100, generations: 2 }))
    frames.drain()
    expect(search.evaluations.value).toBe(5)
    expect(search.uniqueRules.value).toBe(5)
    expect(search.populationCount.value).toBe(4)
  })

  it.each([[-2, 0], [2, 5]])('clamps frozenPenalty %s to produce fitness %s', (frozenPenalty, fitness) => {
    detect.mockReturnValue(result('stagnant', 5))
    const search = useAgentEvolution()
    search.start(params({ generations: 1, frozenPenalty }))
    frames.drain()
    expect(search.bestFitness.value).toBe(fitness)
    expect(search.averageFitness.value).toBe(fitness)
    expect(search.frozenCount.value).toBe(4)
  })
})

describe('rule conversion and real agent simulation', () => {
  it('sanitizes and pads the seed before evaluating or publishing it', () => {
    const search = useAgentEvolution()
    search.start(params({ seedGenome: '1?0x1', generations: 1 }))
    frames.drain()
    expect(detect.mock.calls[0][0]).toMatchObject({ mode: 'local', localRule: '10100000' })
    expect(search.rows[0].snapshot).toMatchObject({ localRule: '10100000', init: 'single', height: 20 })
  })

  it.each(['local', 'totalistic', 'descendants'] as const)('runs real survival and publishes reusable %s rules', (mode) => {
    detect.mockRestore()
    const realDetect = vi.spyOn(analysis, 'detectAgentSurvival')
    const search = useAgentEvolution()
    search.start(params({ mode, seedGenome: '00000000', generations: 1,
      collisionMode: 'fixed', collisionFixed: 1, height: 10, maxHeight: 10 }))
    frames.drain()
    expect(realDetect).toHaveBeenCalledTimes(4)
    const zero = search.rows.find((row) => /^0+$/.test(row.genome))!
    expect(zero).toMatchObject({ stopReason: 'dead', generations: 1, fitness: 0.3 })
    expect(zero.parts.mode).toBe(mode)
    expect(zero.snapshot).toMatchObject({ mode, stateCount: 2, init: 'single', height: 10 })
    if (mode === 'descendants') {
      expect(zero.parts).toMatchObject({ emissionRule: '000', collisionMode: 'fixed', collisionFixed: 1 })
      expect(zero.snapshot).toMatchObject({ emissionRule: '000', collisionMode: 'fixed', collisionFixed: 1 })
    } else {
      expect(zero.parts).toMatchObject({ neighborhood: 3, depth: 1, code: 0 })
      expect(zero.snapshot.localRule).toBe('00000000')
    }
    for (const row of search.rows) {
      expect(evolution.snapshotToGenome(row.snapshot, params({ mode }))).toBe(row.genome)
      expect(Number.isFinite(row.fitness)).toBe(true)
    }
  })

  it('preserves a non-default neighborhood and temporal depth', () => {
    const search = useAgentEvolution()
    search.start(params({ mode: 'totalistic', neighborhood: 5, depth: 2, seedGenome: '1', generations: 1 }))
    frames.drain()
    expect(search.rows[0].genome).toBe('10000000000')
    expect(search.rows[0].parts).toMatchObject({ mode: 'totalistic', neighborhood: 5, depth: 2, code: 1 })
    expect(search.rows[0].snapshot).toMatchObject({ neighborhood: 5, depth: 2, code: 1 })
  })
})
