// Tests for the agent-survival analysis (analysis/agentSurvival): how long an
// observer with a limited memory stays alive while reading the middle column
// of a rule. Exact expectations use elementary rules whose next row does not
// depend on boundary handling or on the initial row content: rule 0 blanks
// every row, rule 204 is the identity (constant rows), rule 51 negates the
// center cell (rows alternate, never empty and never equal to the previous
// one). Rules 30/90/110 are only checked through invariants — their center
// columns depend on the seed and on the boundary conditions.
import { describe, expect, it } from 'vitest'
import { codeToLocalRule } from '../src/utils/caMath'
import { detectAgentSurvival } from '../src/utils/analysis/agentSurvival'
import type { AgentSurvivalOptions, RuleParts } from '../src/types/ca'

const elementary = (code: number): RuleParts => ({
  stateCount: 2,
  mode: 'local',
  code: 0,
  localRule: codeToLocalRule(code, 2),
})

const opts = (over: Partial<AgentSurvivalOptions> = {}): AgentSurvivalOptions => ({
  width: 9,
  height: 8,
  init: 'single',
  memorySize: 2,
  sequenceLength: 1,
  health: 5,
  stagnantRepeats: 0,
  ...over,
})

describe('detectAgentSurvival (analysis/agentSurvival)', () => {
  it('reports a rule that blanks out as dead after one step', () => {
    // Window of 3 never fills before the row dies, so the agent notices nothing.
    const longWindow = detectAgentSurvival(elementary(0), opts({ sequenceLength: 3, height: 10 }))
    expect(longWindow).toMatchObject({
      survived: false,
      stopReason: 'dead',
      generations: 1,
      unknownHits: 0,
      healthLeft: 5,
      learned: 0,
    })

    // With a 1-long window the very first reading is always an unknown hit
    // (memory starts empty), whatever the initial center cell is.
    const shortWindow = detectAgentSurvival(elementary(0), opts({ sequenceLength: 1, height: 10 }))
    expect(shortWindow).toMatchObject({
      stopReason: 'dead',
      generations: 1,
      unknownHits: 1,
      healthLeft: 4,
    })
  })

  it('stops a constant rule as stagnant after stagnantRepeats identical rows', () => {
    // Identity keeps the row byte-identical, so every step counts as a repeat;
    // 2.9 floors to 2 repeats → stop at generation 2, before any sequence of
    // length 4 completes.
    const two = detectAgentSurvival(elementary(204), opts({ sequenceLength: 4, stagnantRepeats: 2.9, height: 10 }))
    expect(two).toMatchObject({
      survived: false,
      stopReason: 'stagnant',
      generations: 2,
      unknownHits: 0,
      learned: 0,
    })

    const three = detectAgentSurvival(elementary(204), opts({ sequenceLength: 4, stagnantRepeats: 3, height: 10 }))
    expect(three).toMatchObject({ stopReason: 'stagnant', generations: 3 })
  })

  it('runs the full height when stagnation is disabled, learning the single constant sequence', () => {
    const r = detectAgentSurvival(elementary(204), opts({ height: 6, memorySize: 2, sequenceLength: 1 }))
    // The middle column never changes: one unknown hit at generation 0, then
    // the same reading is known forever.
    expect(r).toMatchObject({
      survived: true,
      stopReason: 'survived',
      generations: 6,
      unknownHits: 1,
      healthLeft: 4,
      learned: 1,
    })
  })

  it('finds the flipping rule 51 predictable once both window values are memorized', () => {
    // Rule 51 = NOT(center): the column alternates a,b,a,b,... regardless of
    // the initial row — exactly two distinct readings.
    const one = detectAgentSurvival(elementary(51), opts({ height: 8, memorySize: 2, sequenceLength: 1 }))
    expect(one).toMatchObject({
      survived: true,
      stopReason: 'survived',
      generations: 8,
      unknownHits: 2,
      healthLeft: 3,
      learned: 2,
    })

    // A 2-long window sees the same alternation shifted: "ab"/"ba", still two.
    const two = detectAgentSurvival(elementary(51), opts({ height: 8, memorySize: 2, sequenceLength: 2 }))
    expect(two).toMatchObject({ survived: true, generations: 8, unknownHits: 2, learned: 2 })
  })

  it('evicts the least recently seen sequence when memory is too small', () => {
    // memorySize 1 cannot hold both alternating readings: each generation
    // evicts the previous one, every reading is an unknown hit, and health 3
    // runs out exactly at generation 3 (y = 0,1,2 → hits 1,2,3).
    const r = detectAgentSurvival(elementary(51), opts({ height: 10, memorySize: 1, health: 3 }))
    expect(r).toMatchObject({
      survived: false,
      stopReason: 'died',
      generations: 3,
      unknownHits: 3,
      healthLeft: 0,
      learned: 1,
    })
  })

  it('never completes a sequence longer than the run', () => {
    const r = detectAgentSurvival(elementary(51), opts({ height: 4, sequenceLength: 5 }))
    expect(r).toMatchObject({
      survived: true,
      generations: 4,
      unknownHits: 0,
      healthLeft: 5,
      learned: 0,
    })
  })

  it('clamps out-of-range options to their minimums', () => {
    // Everything bottoms out: width 2, height 1, memory 1, window 1, health 1,
    // stagnation off. The first reading is unknown and costs the only health
    // point, so the run dies on the spot.
    const r = detectAgentSurvival(elementary(51), {
      width: 0,
      height: 0.5,
      init: 'single',
      memorySize: 0,
      sequenceLength: 0,
      health: 0,
      stagnantRepeats: -3,
    })
    expect(r).toMatchObject({
      survived: false,
      stopReason: 'died',
      generations: 1,
      unknownHits: 1,
      healthLeft: 0,
      learned: 1,
    })
  })

  it('keeps the accounting consistent for chaotic and complex rules (random init)', () => {
    for (const code of [30, 90, 110]) {
      const r = detectAgentSurvival(
        elementary(code),
        opts({ width: 31, height: 60, init: 'random', sequenceLength: 3, memorySize: 8, health: 200, stagnantRepeats: 2 }),
      )
      expect(r.generations).toBeGreaterThanOrEqual(1)
      expect(r.generations).toBeLessThanOrEqual(60)
      expect(r.unknownHits).toBeLessThanOrEqual(r.generations)
      expect(r.learned).toBeLessThanOrEqual(8)
      expect(r.survived).toBe(r.stopReason === 'survived')
      if (r.survived) {
        expect(r.generations).toBe(60)
      }
      if (r.stopReason === 'died') {
        expect(r.healthLeft).toBe(0)
      } else {
        // Health is only ever spent on unknown hits (clamped at 0 on death).
        expect(r.healthLeft).toBe(200 - r.unknownHits)
      }
    }
  })

  it('never reports more unknown hits with a larger memory (rule 30)', () => {
    const run = (memorySize: number) =>
      detectAgentSurvival(
        elementary(30),
        opts({ width: 31, height: 60, init: 'random', sequenceLength: 3, memorySize, health: 200 }),
      )
    const small = run(1)
    const large = run(64)
    // Rows evolve identically and health 200 cannot run out within 60
    // generations, so both runs stop at the same generation; a 64-slot LRU
    // cache holds every possible 3-long sequence (≤ 2^3), making each one
    // unknown at most once.
    expect(large.generations).toBe(small.generations)
    expect(large.unknownHits).toBeLessThanOrEqual(small.unknownHits)
    expect(large.unknownHits).toBeLessThanOrEqual(2 ** 3)
  })
})
