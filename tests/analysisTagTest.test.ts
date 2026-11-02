// Tests for the single-rule "test against every analysis" helper
// (analysis/tagTest): shape of the per-analysis result list, the optional
// custom-search entry, and class-level expectations for canonical rules
// (0 = everything dies, 204 = identity, 30/90 = chaotic).
import { describe, expect, it } from 'vitest'
import { codeToLocalRule } from '../src/utils/caMath'
import { testRuleAgainstAllTags } from '../src/utils/analysis/tagTest'
import type { TagTestResult } from '../src/utils/analysis/tagTest'
import {
  AGENT_TAG,
  ALL_STATES_TAG,
  ANALYSIS_TAGS,
  CHAOS2_TAG,
  CHAOS_TAG,
  CUSTOM_ANY,
  CUSTOM_SEARCH_TAG,
  FIELDS_TAG,
  GLIDERS_TAG,
  LARGE_STRUCTURES_TAG,
  LINES_TAG,
} from '../src/constants/ca'
import type { CustomPattern, RuleParts } from '../src/types/ca'

/** Elementary (2-state, radius-1) rule by Wolfram code, as local-mode RuleParts. */
const elementary = (code: number): RuleParts => ({
  stateCount: 2,
  mode: 'local',
  code: 0,
  localRule: codeToLocalRule(code, 2),
})

/** The one entry with the given tag; fails if it is missing or duplicated. */
const byTag = (results: TagTestResult[], tag: string): TagTestResult => {
  const hits = results.filter((r) => r.tag === tag)
  expect(hits).toHaveLength(1)
  return hits[0]
}

/** The single 'class' entry; fails if there is not exactly one. */
const classEntry = (results: TagTestResult[]): TagTestResult => {
  const hits = results.filter((r) => r.kind === 'class')
  expect(hits).toHaveLength(1)
  return hits[0]
}

// Tags of the always-present orthogonal analyses (custom search is opt-in).
const ORTHOGONAL_TAGS = [
  FIELDS_TAG,
  GLIDERS_TAG,
  LINES_TAG,
  CHAOS_TAG,
  CHAOS2_TAG,
  ALL_STATES_TAG,
  AGENT_TAG,
  LARGE_STRUCTURES_TAG,
].sort()

const singleLiveCell: CustomPattern = { id: 'single-live-cell', width: 1, height: 1, cells: [1] }
const allWildcard: CustomPattern = { id: 'all-wildcard', width: 1, height: 1, cells: [CUSTOM_ANY] }
const zeroWidth: CustomPattern = { id: 'zero-width', width: 0, height: 1, cells: [] }

describe('testRuleAgainstAllTags (analysis/tagTest)', () => {
  it('returns one well-formed result per analysis (9 without custom patterns)', () => {
    const results = testRuleAgainstAllTags(elementary(30))

    expect(results).toHaveLength(9)
    for (const r of results) {
      expect(Object.keys(r).sort()).toEqual(['kind', 'passed', 'tag'])
      expect(typeof r.tag).toBe('string')
      expect(r.tag.length).toBeGreaterThan(0)
      expect(typeof r.passed).toBe('boolean')
      expect(['class', 'orthogonal']).toContain(r.kind)
    }

    // Tags are unique — one line per analysis, safe to key a UI list by them.
    const tags = results.map((r) => r.tag)
    expect(new Set(tags).size).toBe(tags.length)

    // Exactly one class entry, pushed first, always reported as passed.
    const cls = classEntry(results)
    expect(cls).toBe(results[0])
    expect(cls.passed).toBe(true)

    // The remaining eight are the fixed orthogonal analyses.
    expect(results.filter((r) => r.kind === 'orthogonal').map((r) => r.tag).sort()).toEqual(ORTHOGONAL_TAGS)
  })

  it('adds exactly one customSearch entry when a usable template is supplied', () => {
    const results = testRuleAgainstAllTags(elementary(30), [singleLiveCell])

    expect(results).toHaveLength(10)
    const cs = byTag(results, CUSTOM_SEARCH_TAG)
    expect(cs.kind).toBe('orthogonal')
    expect(typeof cs.passed).toBe('boolean')

    // The custom-search line is added to the fixed set, not instead of it.
    expect(results.filter((r) => r.kind === 'orthogonal').map((r) => r.tag).sort()).toEqual(
      [...ORTHOGONAL_TAGS, CUSTOM_SEARCH_TAG].sort()
    )
    expect(classEntry(results)).toBe(results[0])
  })

  it('omits customSearch when no template has a concrete cell', () => {
    const results = testRuleAgainstAllTags(elementary(30), [allWildcard, zeroWidth])

    expect(results).toHaveLength(9)
    expect(results.some((r) => r.tag === CUSTOM_SEARCH_TAG)).toBe(false)
  })

  it('rule 0 (everything dies) gets no movement or chaos tags', () => {
    const results = testRuleAgainstAllTags(elementary(0))

    expect(classEntry(results).tag).toBe(ANALYSIS_TAGS.DEAD)
    expect(byTag(results, GLIDERS_TAG).passed).toBe(false)
    // Absence-of-chaos tags ARE awarded: a dead diagram is not chaotic.
    expect(byTag(results, CHAOS_TAG).passed).toBe(true)
    // NoChaos2 is not asserted: with cutTop 0 and ignoreStatic, only the blocks of the
    // random first rows are counted, so a rule that dies at once looks "chaotic" there.
  })

  it('rule 204 (identity) is classified Fixed', () => {
    const results = testRuleAgainstAllTags(elementary(204))

    expect(classEntry(results)).toMatchObject({ tag: ANALYSIS_TAGS.FIXED, passed: true, kind: 'class' })
  })

  it('rule 30 is chaotic by class', () => {
    const results = testRuleAgainstAllTags(elementary(30))
    expect(classEntry(results).tag).toBe(ANALYSIS_TAGS.CHAOTIC)
  })

  it('rule 90 is chaotic by class', () => {
    const results = testRuleAgainstAllTags(elementary(90))
    expect(classEntry(results).tag).toBe(ANALYSIS_TAGS.CHAOTIC)
  })
})
