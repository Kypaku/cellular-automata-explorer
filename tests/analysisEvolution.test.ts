// Tests for the genome helpers of the evolutionary rule search.
// All randomness is injected deterministically: `randFrom` replays a fixed
// sequence forever, `lcg` is a tiny seeded generator returning values in [0, 1).
import { describe, expect, it } from 'vitest'
import type { RuleGenomeContext } from '../src/types/ca'
import {
  crossoverGenomes,
  genomeKey,
  genomeLength,
  genomeToParts,
  genomeToTotalisticCode,
  jitterGenome,
  mutateGenome,
  mutateNovelGenome,
  randomGenome,
  sanitizeGenome,
  tournamentPick,
} from '../src/utils/analysis/evolution'

function randFrom(values: number[]): () => number {
  let i = 0
  return () => values[i++ % values.length]
}

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 0x100000000
  }
}

type Individual = { fitness: number; genome: string }
const ind = (fitness: number, genome: string): Individual => ({ fitness, genome })

const ctx2t: RuleGenomeContext = { stateCount: 2, mode: 'totalistic' }
const ctx2l: RuleGenomeContext = { stateCount: 2, mode: 'local' }
const ctx3t: RuleGenomeContext = { stateCount: 3, mode: 'totalistic' }
const ctx3l: RuleGenomeContext = { stateCount: 3, mode: 'local' }
const ctxDesc2: RuleGenomeContext = { stateCount: 2, mode: 'descendants' }
const ctxDesc3: RuleGenomeContext = { stateCount: 3, mode: 'descendants' }

describe('genomeLength', () => {
  it('totalistic: one gene per neighbour sum, taps*(states-1)+1', () => {
    expect(genomeLength(ctx2t)).toBe(4) // 3 binary cells: sums 0..3
    expect(genomeLength(ctx3t)).toBe(7) // 3*(3-1)+1
    expect(genomeLength({ stateCount: 2, mode: 'totalistic', neighborhood: 5, depth: 2 })).toBe(11) // (5*2)*1+1
  })

  it('local: one gene per neighborhood pattern, states^taps', () => {
    expect(genomeLength(ctx2l)).toBe(8) // 2^3
    expect(genomeLength(ctx3l)).toBe(27) // 3^3
  })

  it('descendants: 3*(states-1) emitted children, ignores neighborhood/depth', () => {
    expect(genomeLength(ctxDesc2)).toBe(3)
    expect(genomeLength({ stateCount: 5, mode: 'descendants' })).toBe(12)
    expect(genomeLength({ stateCount: 3, mode: 'descendants', neighborhood: 7, depth: 5 })).toBe(6)
  })
})

describe('randomGenome', () => {
  it('maps injected rand values onto digits floor(rand*states)', () => {
    // 0 -> '0', 0.5 -> '1', 0.74 -> '1', 0.999 -> '1' in base 2
    expect(randomGenome(ctx2t, randFrom([0, 0.5, 0.74, 0.999]))).toBe('0111')
  })

  it('length matches genomeLength and digits stay in the state alphabet', () => {
    for (const ctx of [ctx2t, ctx2l, ctx3t, ctx3l, ctxDesc2]) {
      const genome = randomGenome(ctx, lcg(11))
      expect(genome).toHaveLength(genomeLength(ctx))
      expect(genome).toMatch(new RegExp(`^[0-${ctx.stateCount - 1}]+$`))
    }
  })
})

describe('sanitizeGenome', () => {
  it('valid genome of exact length passes through unchanged', () => {
    expect(sanitizeGenome('0110', ctx2t)).toBe('0110')
  })

  it('truncates overlong input to the genome length', () => {
    expect(sanitizeGenome('101010', ctx2t)).toBe('1010')
    // trailing junk is dropped before or after truncation — same result
    expect(sanitizeGenome('0120129', ctxDesc3)).toBe('012012')
  })

  it('pads short input up to the genome length with valid genes', () => {
    const padded = sanitizeGenome('1', ctx2t)
    expect(padded).toHaveLength(4)
    expect(padded).toMatch(/^1[01]{3}$/)
  })

  it('invalid digits never survive into the result', () => {
    const cleaned = sanitizeGenome('0a1b2', ctx2t)
    expect(cleaned).toHaveLength(4)
    expect(cleaned).toMatch(/^01[01]{2}$/) // valid prefix kept, everything else is valid binary
    expect(sanitizeGenome('9', ctxDesc3)).toMatch(/^[012]{6}$/)
  })
})

describe('mutateGenome', () => {
  it('rate 0 (and negative rate) returns the genome untouched', () => {
    expect(mutateGenome('0110', ctx2t, 0, randFrom([0.99]))).toBe('0110')
    expect(mutateGenome('0110', ctx2t, -1, lcg(1))).toBe('0110')
  })

  it('rate 1 in base 2 flips every gene: the shift is always 1', () => {
    expect(mutateGenome('0110', ctx2t, 1, lcg(7))).toBe('1001')
  })

  it('rate 1 with zero-valued rand adds 1 mod states to every gene', () => {
    expect(mutateGenome('012', ctx3l, 1, randFrom([0]))).toBe('120')
  })

  it('preserves length and alphabet under a random-ish rand', () => {
    const genome = randomGenome(ctx3t, lcg(21))
    const mutated = mutateGenome(genome, ctx3t, 0.5, lcg(22))
    expect(mutated).toHaveLength(genome.length)
    expect(mutated).toMatch(/^[012]+$/)
  })
})

describe('jitterGenome', () => {
  it('redraws one deterministic gene: index and shift both sampled as 0', () => {
    expect(jitterGenome('0000', ctx3l, 1, randFrom([0, 0]))).toBe('1000')
  })

  it('count 0 still changes one gene (rounds are clamped to >= 1)', () => {
    expect(jitterGenome('0000', ctx3l, 0, randFrom([0, 0]))).toBe('1000')
  })

  it('two deterministic draws change two genes', () => {
    // r1: at 0, shift 1 -> '1'; r2: at floor(0.4*3)=1, shift 1 -> '1'
    expect(jitterGenome('000', ctx2l, 2, randFrom([0, 0.5, 0.4, 0]))).toBe('110')
  })

  it('changes exactly count genes even when rand repeats a position', () => {
    // with replacement both rounds would hit gene 0 and undo each other ('00')
    expect(jitterGenome('00', ctx2l, 2, randFrom([0]))).toBe('11')
    const genome = '0'.repeat(12)
    const jittered = jitterGenome(genome, ctx2l, 5, lcg(8))
    expect([...jittered].filter((g, i) => g !== genome[i])).toHaveLength(5)
  })

  it('count above the genome length keeps the result a valid genome', () => {
    const genome = randomGenome(ctx3l, lcg(4))
    const jittered = jitterGenome(genome, ctx3l, genome.length + 10, lcg(5))
    expect(jittered).toHaveLength(genome.length)
    expect(jittered).toMatch(/^[012]+$/)
  })

  it('empty genome is returned as is', () => {
    expect(jitterGenome('', ctx2l, 3, lcg(6))).toBe('')
  })
})

describe('mutateNovelGenome', () => {
  it('returns the fully mutated child when nothing is taken', () => {
    expect(mutateNovelGenome('0110', ctx2t, 1, { rand: randFrom([0]) })).toBe('1001')
  })

  it('rate 0 mutation is a no-op, so it escapes via the jitter', () => {
    // mutate returns '00' unchanged -> rejected; jitter flips gene 0 -> '10'
    expect(mutateNovelGenome('00', ctxDesc2, 0, { rand: randFrom([0, 0]) })).toBe('10')
  })

  it('skips a child reported by isTaken and returns the nudged variant', () => {
    // child '1001' is taken; jitter of '1001' flips gene 0 -> '0001'
    const child = mutateNovelGenome('0110', ctx2t, 1, { rand: randFrom([0]), isTaken: (g) => g === '1001' })
    expect(child).toBe('0001')
  })

  it('gives up with null when every candidate is taken', () => {
    expect(mutateNovelGenome('0110', ctx2t, 1, { rand: lcg(8), isTaken: () => true })).toBeNull()
  })
})

describe('crossoverGenomes', () => {
  it('picks each gene from parent a or b according to the coin', () => {
    expect(crossoverGenomes('0000', '1111', randFrom([0, 0.9, 0, 0.9]))).toBe('0101')
  })

  it('child length is the shorter parent length', () => {
    expect(crossoverGenomes('0123', '98', randFrom([0.1, 0.6]))).toBe('08')
  })

  it('every gene comes from a parent at the same position', () => {
    const a = '0022'
    const b = '2200'
    const child = crossoverGenomes(a, b, lcg(3))
    expect(child).toHaveLength(4)
    for (let i = 0; i < 4; i++) {
      expect([a[i], b[i]]).toContain(child[i])
    }
  })
})

describe('tournamentPick', () => {
  const pop = [ind(1, 'aa'), ind(5, 'bb'), ind(3, 'cc')]

  it('size 1 returns the element at floor(rand*length)', () => {
    expect(tournamentPick(pop, 1, randFrom([0]))).toBe(pop[0])
    expect(tournamentPick(pop, 1, randFrom([0.5]))).toBe(pop[1])
    expect(tournamentPick(pop, 1, randFrom([0.999]))).toBe(pop[2])
  })

  it('the fittest of the sampled candidates wins', () => {
    // samples indices 0, 1, 2 -> fitness 1, 5, 3 -> winner is pop[1]
    expect(tournamentPick(pop, 3, randFrom([0, 0.34, 0.67]))).toBe(pop[1])
  })

  it('equal fitness does not dethrone the incumbent (strict >)', () => {
    const tied = [ind(5, 'xx'), ind(5, 'yy')]
    expect(tournamentPick(tied, 2, randFrom([0.75, 0]))).toBe(tied[1])
  })

  it('size is clamped to the population size; size < 1 becomes a single sample', () => {
    const duo = [ind(1, 'pp'), ind(9, 'qq')]
    expect(tournamentPick(duo, 100, randFrom([0.99, 0]))).toBe(duo[1])
    expect(tournamentPick(duo, 0, randFrom([0.2]))).toBe(duo[0])
    expect(tournamentPick(duo, 0, randFrom([0.99]))).toBe(duo[1])
  })
})

describe('genomeKey', () => {
  it('same genome -> same key, different genomes -> different keys', () => {
    expect(genomeKey('0110')).toBe(genomeKey('0110'))
    expect(genomeKey('0110')).not.toBe(genomeKey('0111'))
    expect(genomeKey('01')).not.toBe(genomeKey('10'))
    expect(genomeKey('00')).not.toBe(genomeKey('0')) // length differs
    expect(genomeKey('0110')).toMatch(/^4:/)
  })
})

describe('genomeToTotalisticCode', () => {
  it('reads genes as base-states digits, gene 0 least significant', () => {
    expect(genomeToTotalisticCode('0110', 2)).toBe(6)
    expect(genomeToTotalisticCode('0111011', 2)).toBe(110) // elementary rule 110
    expect(genomeToTotalisticCode('222', 3)).toBe(26) // 2 + 2*3 + 2*9
  })
})

describe('genomeToParts', () => {
  it('local mode: genome becomes the rule table, code stays 0, defaults n=3 d=1', () => {
    const parts = genomeToParts('01101110', ctx2l)
    expect(parts).toMatchObject({ stateCount: 2, mode: 'local', code: 0, localRule: '01101110', neighborhood: 3, depth: 1 })
    expect(parts.totalisticRule).toBeUndefined()
    expect(parts.emissionRule).toBeUndefined()
  })

  it('totalistic mode (small): genome becomes the numeric code', () => {
    const parts = genomeToParts('0110', ctx2t)
    expect(parts).toMatchObject({ stateCount: 2, mode: 'totalistic', code: 6, localRule: '', neighborhood: 3, depth: 1 })
    expect(parts.totalisticRule).toBeUndefined()
  })

  it('totalistic mode keeps explicit neighborhood/depth', () => {
    const ctx: RuleGenomeContext = { stateCount: 2, mode: 'totalistic', neighborhood: 5, depth: 2 }
    const parts = genomeToParts('00000000001', ctx) // 11 genes, last is 1 -> 2^10
    expect(parts.code).toBe(1024)
    expect(parts.neighborhood).toBe(5)
    expect(parts.depth).toBe(2)
  })
  it('totalistic mode (huge): falls back to the digit table when the code would exceed 2^53', () => {
    const ctx: RuleGenomeContext = { stateCount: 5, mode: 'totalistic', neighborhood: 7, depth: 2 }
    const genome = randomGenome(ctx, lcg(9)) // 57 genes; max code 5^57 far exceeds 2^53
    const parts = genomeToParts(genome, ctx)
    expect(parts.mode).toBe('totalistic')
    expect(parts.code).toBe(0)
    expect(parts.totalisticRule).toBe(genome)
    expect(parts.neighborhood).toBe(7)
    expect(parts.depth).toBe(2)
  })

  it('descendants mode: genome becomes the emission rule, collision settings pass through', () => {
    const parts = genomeToParts('012012', { stateCount: 3, mode: 'descendants', collisionMode: 'fixed', collisionFixed: 2 })
    expect(parts).toMatchObject({
      stateCount: 3,
      mode: 'descendants',
      code: 0,
      localRule: '',
      emissionRule: '012012',
      collisionMode: 'fixed',
      collisionFixed: 2,
    })
    expect(parts.neighborhood).toBeUndefined()
  })

  it('descendants mode: default collision and clamped collisionFixed stay inside the state range', () => {
    const defaults = genomeToParts('010', ctxDesc2)
    expect(['sum', 'random', 'fixed']).toContain(defaults.collisionMode)
    expect(defaults.collisionFixed).toBeGreaterThanOrEqual(0)
    expect(defaults.collisionFixed).toBeLessThan(2) // base 2: states 0..1
    const clamped = genomeToParts('012012', { stateCount: 3, mode: 'descendants', collisionFixed: 99 })
    expect(clamped.collisionFixed).toBeGreaterThanOrEqual(0)
    expect(clamped.collisionFixed).toBeLessThan(3) // base 3: states 0..2
  })
})
