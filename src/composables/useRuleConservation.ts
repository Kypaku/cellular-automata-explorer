import { computed, ref, shallowRef, type Ref } from 'vue'
import { buildConservingRule, canCheckConservation, checkConservation } from '../utils/caConservation'
import {
  buildLocalRuleFromTotalistic,
  canMaterializeLocal,
  getConfig,
  padRight,
  sanitizeStateString,
  stateDigitAt,
  toBaseN,
} from '../utils/caMath'
import type { CaConfig, RuleMode, RuleSnapshot } from '../types/ca'

/** The template (window) that breaks conservation, spelled out for the UI. */
export interface ConservationConflict {
  /** Rule template index of the window. */
  index: number
  /** States of the window cells, leftmost first. */
  cells: number[]
  /** Position of the centre cell in `cells`. */
  centre: number
  /** What the rule writes for this window. */
  output: number
}

/** Everything the conservation panel shows about the current rule. */
export interface ConservationView {
  supported: boolean
  conserves: boolean
  detail: string
  conflict: ConservationConflict | null
}

/**
 * The current rule as a full template table, or `null` when it has none:
 * descendants rules are not template rules, and tables too large to
 * materialize cannot be walked. Totalistic rules are expanded into their
 * equivalent template table (the same one "convert to templates" produces).
 */
export function conservationRuleTable(
  mode: RuleMode,
  stateCount: number,
  neighborhood: number,
  depth: number,
  totalisticCode: number,
  ruleInput: string,
  totalisticRule?: string
): string | null {
  if (mode === 'descendants') {
    return null
  }
  const config = getConfig(stateCount, neighborhood, depth)
  if (!canMaterializeLocal(config)) {
    return null
  }
  if (mode === 'totalistic') {
    return buildLocalRuleFromTotalistic(totalisticCode, stateCount, neighborhood, depth, totalisticRule) || null
  }
  return padRight(sanitizeStateString(ruleInput, config.localDigits, stateCount), config.localDigits)
}

/** Runs {@link checkConservation} and spells out the offending template, if any. */
export function describeConservation(rule: string, config: CaConfig, particle: number): ConservationView {
  const result = checkConservation(rule, config, particle)
  let conflict: ConservationConflict | null = null
  if (result.supported && !result.conserves && result.conflictIndex >= 0) {
    const label = toBaseN(result.conflictIndex, config.neighborhood, config.states)
    const cells: number[] = []
    for (let i = 0; i < label.length; i++) {
      cells.push(stateDigitAt(label, i))
    }
    conflict = {
      index: result.conflictIndex,
      cells,
      centre: config.radius,
      output: stateDigitAt(rule, result.conflictIndex),
    }
  }
  return { supported: result.supported, conserves: result.conserves, detail: result.detail, conflict }
}

/** Number of positions where two equally long rule strings differ. */
function countChanged(before: string, after: string): number {
  let changed = 0
  for (let i = 0; i < after.length; i++) {
    if (before.charCodeAt(i) !== after.charCodeAt(i)) {
      changed += 1
    }
  }
  return changed
}

/** Inputs of {@link useRuleConservation}: the explorer state it reads and the actions it calls. */
export interface RuleConservationOptions {
  mode: Ref<RuleMode>
  stateCount: Ref<number>
  neighborhood: Ref<number>
  depth: Ref<number>
  /** The explorer's code value: in totalistic mode this is the totalistic code. */
  codeValue: Ref<number>
  /** Totalistic digit table when codes exceed 2^53 (it then replaces `codeValue`), else undefined. */
  totalisticRule?: () => string | undefined
  /** The local rule string as typed in the rule input. */
  ruleInputValue: Ref<string>
  /** Applies a template rule as the current rule (switches to "by templates"). */
  applyRule: (rule: string) => void
  captureRuleSnapshot: () => RuleSnapshot
  applyRuleSnapshot: (snapshot: RuleSnapshot) => void
  /** Random source for {@link buildConservingRule}; tests pass a seeded one. */
  random?: () => number
}

/**
 * Static "particle" analysis of the current rule (see utils/caConservation):
 * does it keep the number of cells in state k constant, and if not, which
 * template breaks it. Unlike the scan-based analyses this needs no run - it is
 * a property of the rule table, so the verdict follows the rule as it changes.
 *
 * `makeConserving` replaces the current rule with the closest conserving rule
 * that {@link buildConservingRule} finds; `undo` brings back the rule that was
 * current before the last such replacement.
 */
export function useRuleConservation(options: RuleConservationOptions) {
  const particle = ref(1)
  /** Rule that was current before the last "make conserving", for undo. */
  const previousSnapshot = shallowRef<RuleSnapshot | null>(null)
  /** Short report of the last "make conserving", with the rule and the state it speaks of. */
  const report = shallowRef<{ text: string; rule: string; particle: number } | null>(null)

  const config = computed(() => getConfig(options.stateCount.value, options.neighborhood.value, options.depth.value))

  /** The chosen state, kept inside the current state range. */
  const activeParticle = computed(() => Math.max(0, Math.min(options.stateCount.value - 1, Math.floor(particle.value) || 0)))

  const isTemplateRule = computed(() => options.mode.value !== 'descendants')
  const supported = computed(() => isTemplateRule.value && canCheckConservation(config.value))

  /** Why the check is off, or '' when it is available. */
  const unsupportedText = computed(() => {
    if (!isTemplateRule.value) {
      return 'Descendants rules are not template tables, so conservation is checked only for totalistic and template rules.'
    }
    if (!supported.value) {
      // The module says why (several previous rows, or a table too large to walk).
      return checkConservation('', config.value, activeParticle.value).detail
    }
    return ''
  })

  const ruleTable = computed(() =>
    supported.value
      ? conservationRuleTable(
          options.mode.value,
          options.stateCount.value,
          options.neighborhood.value,
          options.depth.value,
          options.codeValue.value,
          options.ruleInputValue.value,
          options.totalisticRule?.()
        )
      : null
  )

  const view = computed<ConservationView | null>(() =>
    ruleTable.value === null ? null : describeConservation(ruleTable.value, config.value, activeParticle.value)
  )

  /** The report while its rule and state are still the current ones, else empty. */
  const lastChange = computed(() => {
    const last = report.value
    return last && last.rule === ruleTable.value && last.particle === activeParticle.value ? last.text : ''
  })

  const canUndo = computed(() => previousSnapshot.value !== null)

  function setParticle(value: number): void {
    particle.value = Math.max(0, Math.min(options.stateCount.value - 1, Math.floor(Number(value)) || 0))
  }

  /** Replaces the current rule with a conserving one; returns false when nothing was applied. */
  function makeConserving(): boolean {
    const base = ruleTable.value
    if (base === null) {
      return false
    }
    const next = buildConservingRule(base, config.value, activeParticle.value, options.random)
    if (next === null) {
      return false
    }
    const changed = countChanged(base, next)
    const before = options.captureRuleSnapshot()
    // Converting mode or removing random choices is still a meaningful change.
    if (changed === 0 && options.mode.value === 'local' && !before.stochastic) {
      report.value = {
        text: 'The rule already conserved this state; nothing changed.',
        rule: base,
        particle: activeParticle.value,
      }
      return false
    }
    options.applyRule(next)
    previousSnapshot.value = before
    report.value = {
      text:
        changed === 0
          ? 'The rule already conserved this state; nothing changed.'
          : `Applied: ${changed} of ${next.length} templates changed.`,
      rule: next,
      particle: activeParticle.value,
    }
    return true
  }

  /** Restores the rule that was current before the last "make conserving". */
  function undo(): void {
    const snapshot = previousSnapshot.value
    if (!snapshot) {
      return
    }
    previousSnapshot.value = null
    report.value = null
    options.applyRuleSnapshot(snapshot)
  }

  return {
    particle: activeParticle,
    supported,
    unsupportedText,
    view,
    canUndo,
    lastChange,
    setParticle,
    makeConserving,
    undo,
  }
}
