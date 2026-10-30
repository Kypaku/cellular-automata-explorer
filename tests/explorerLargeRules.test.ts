// The interactive explorer with rule tables too large to materialize
// (many states / cells / previous rows): refreshing or randomizing the rule
// must not build or convert the full `states^(cells*depth)` table.
import { describe, expect, it } from 'vitest'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import { getConfig, LOCAL_MATERIALIZE_LIMIT } from '../src/utils/caMath'

/** Explorer in local mode with 3 states, 7 cells, 2 previous rows (3^14 = 4 782 969 templates). */
function largeLocalExplorer() {
  const ca = useCellularAutomaton()
  ca.initialize()
  ca.setStateCount(3)
  ca.setNeighborhood(7)
  ca.setDepth(2)
  expect(getConfig(3, 7, 2).localDigits).toBeGreaterThan(LOCAL_MATERIALIZE_LIMIT)
  expect(ca.mode.value).toBe('local')
  return ca
}

describe('explorer with a local rule table too large to materialize', () => {
  it('does not turn the rule into a numeric code on refresh (the code control is hidden)', () => {
    const ca = largeLocalExplorer()
    expect(ca.showCodeControl.value).toBe(false)
    ca.applyRuleJson('1'.repeat(1000))
    // Converting meant padding the rule to all 3^14 digits on every refresh
    // (4 states or 2 states with depth 4: 2^28 digits, out of memory).
    expect(ca.codeValue.value).toBe(0)
  })

  it('draws a random rule no longer than the materialize limit', () => {
    const ca = largeLocalExplorer()
    ca.onRandomRule()
    // It used to draw all 3^14 digits (4 states, 7 cells, 2 rows: 4^14, out of memory).
    expect(ca.ruleInputValue.value.length).toBe(LOCAL_MATERIALIZE_LIMIT)
    expect(ca.ruleInputValue.value).toMatch(/^[012]+$/)
  })

  it('a legend click edits one template without expanding the whole table', () => {
    const ca = largeLocalExplorer()
    ca.applyRuleJson('12')
    ca.onLegendCellClick(5)
    // It used to pad the rule to all 3^14 digits (4 states, 7 cells, 2 rows: 4^14, out of memory).
    expect(ca.ruleInputValue.value.length).toBeLessThanOrEqual(LOCAL_MATERIALIZE_LIMIT)
    expect(ca.ruleInputValue.value.slice(0, 6)).toBe('120001')
    ca.onLegendCellClick(0, -1)
    expect(ca.ruleInputValue.value.slice(0, 6)).toBe('020001')
  })
})
