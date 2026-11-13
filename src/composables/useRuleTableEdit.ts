import type { RuleSnapshot } from '../types/ca'
import { cycleKeepingRandom } from '../utils/ca03/ruleTable'

export interface RuleTableEditOptions {
  snapshot: () => RuleSnapshot
  /** Templates with a random output of the current rule, or null. */
  randomTemplates: () => Record<string, string> | null
  /** The explorer's own edit of one rule digit: a click on a legend square. */
  cycleLegendCell: (index: number, direction: 1 | -1) => void
  applyRuleJson: (rule: string, options: Record<string, string> | null) => void
}

/**
 * A click in the rule table. It is the same edit as a click on a legend square,
 * so the mode, the code and the link follow; random templates other than the
 * clicked one are kept.
 */
export function useRuleTableEdit(options: RuleTableEditOptions) {
  function cycle(index: number, direction: 1 | -1 = 1): void {
    const base = options.snapshot()
    const random = options.randomTemplates()
    if (base.mode === 'local' && random) {
      const next = cycleKeepingRandom(base.localRule, random, base.stateCount, base.neighborhood ?? 3, index, direction)
      options.applyRuleJson(next.rule, next.options)
      return
    }
    options.cycleLegendCell(index, direction)
  }
  return { cycle }
}
