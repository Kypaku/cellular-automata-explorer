// Turns "Famous rules" gallery entries (src/constants/famousRules.ts) into the
// explorer's rule representations: classifier/evolver parts for previews and
// a RuleSnapshot that the explorer applies like a tagged rule.
import { codeToLocalRule } from './caMath'
import type { FamousRule, RuleMode, RuleParts, RuleSnapshot } from '../types/ca'

/** Gallery rules always read 3 cells of 1 previous row. */
const NEIGHBORHOOD = 3
const DEPTH = 1

/** Evolver parts of a gallery rule (used to draw its preview). */
export function famousRuleParts(rule: FamousRule): RuleParts {
  return rule.mode === 'totalistic'
    ? { stateCount: rule.stateCount, mode: 'totalistic', code: rule.code, localRule: '', neighborhood: NEIGHBORHOOD, depth: DEPTH }
    : {
        stateCount: rule.stateCount,
        mode: 'local',
        code: 0,
        localRule: codeToLocalRule(rule.code, rule.stateCount, NEIGHBORHOOD, DEPTH),
        neighborhood: NEIGHBORHOOD,
        depth: DEPTH,
      }
}

/**
 * The snapshot that makes a gallery rule the current one. Only the rule fields
 * change; `base` (normally the explorer's current snapshot) supplies the rest,
 * and applyRuleSnapshot leaves init, seed, size and noise as they are anyway.
 * When the state count stays the same, the totalistic code and emission rule
 * of the other modes are kept.
 */
export function famousRuleSnapshot(rule: FamousRule, base: RuleSnapshot): RuleSnapshot {
  const sameStates = base.stateCount === rule.stateCount
  const parts = famousRuleParts(rule)
  return {
    ...base,
    stateCount: rule.stateCount,
    mode: rule.mode,
    code: rule.mode === 'totalistic' ? rule.code : sameStates ? base.code : 0,
    // A digit table (codes past 2^53) would override the gallery code; it only
    // travels along, like the code, for a local rule of the same state count.
    totalisticRule: rule.mode === 'local' && sameStates ? base.totalisticRule : undefined,
    localRule: parts.localRule,
    neighborhood: NEIGHBORHOOD,
    depth: DEPTH,
    emissionRule: sameStates ? base.emissionRule : undefined,
    stochastic: undefined,
  }
}

/** The explorer state a gallery rule is compared against. */
export interface CurrentRuleRef {
  mode: RuleMode
  stateCount: number
  neighborhood: number
  depth: number
  /** The explorer's code: totalistic code, or local rule code. */
  codeValue: number
}

/** True when the explorer currently runs exactly this gallery rule. */
export function isCurrentFamousRule(rule: FamousRule, current: CurrentRuleRef): boolean {
  return (
    current.mode === rule.mode &&
    current.stateCount === rule.stateCount &&
    current.neighborhood === NEIGHBORHOOD &&
    current.depth === DEPTH &&
    current.codeValue === rule.code
  )
}
