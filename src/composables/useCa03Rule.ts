import { computed, ref, shallowRef, type Ref } from 'vue'
import type { RuleSnapshot } from '../types/ca'
import { LOCAL_MATERIALIZE_LIMIT, getConfig, normalizeStateCount } from '../utils/caMath'
import { partsFromSnapshot } from '../utils/caMath'
import { fromTable, toTable, type RuleTable } from '../utils/ca03/rule'
import { ruleLabel } from '../utils/ca03/tasks'

/** The panel that changed the rule; only it shows the note and the undo. */
export type Ca03Source = 'metrics' | 'formula' | 'golly' | 'passport'

export interface Ca03RuleOptions {
  /** Current rule and settings; reads only, so it can back a computed. */
  snapshot: () => RuleSnapshot
  grid: Ref<Uint8Array[]>
  noise: Ref<number>
  hasRandomTemplates: () => boolean
  applyRuleSnapshot: (snapshot: RuleSnapshot) => void
  applySeed: (seed: string) => void
}

export const BLOCKED_DESCENDANTS =
  'Descendants rules have no template table, so this panel works only with totalistic and template rules.'
export const blockedDepth = (depth: number) =>
  `This panel works only at depth 1. At depth ${depth} a predecessor is a block of ${depth} rows, not a single row.`
export const blockedSize = (k: number, n: number, digits: number) =>
  `The table of ${k} states and ${n} cells has ${digits} templates, more than the ${LOCAL_MATERIALIZE_LIMIT} this panel can hold.`

function sameTable(a: RuleTable, b: RuleTable): boolean {
  return a.k === b.k && a.n === b.n && a.table.length === b.table.length && a.table.every((v, i) => v === b.table[i])
}

/** The current rule as a table, for the 0.3 panels: everything they read and everything they change. */
export function useCa03Rule(options: Ca03RuleOptions) {
  const blocked = computed<string>(() => {
    const snapshot = options.snapshot()
    if (snapshot.mode === 'descendants') return BLOCKED_DESCENDANTS
    const depth = snapshot.depth ?? 1
    if (depth !== 1) return blockedDepth(depth)
    const k = normalizeStateCount(snapshot.stateCount)
    const config = getConfig(k, snapshot.neighborhood, 1)
    return config.localDigits > LOCAL_MATERIALIZE_LIMIT ? blockedSize(k, config.neighborhood, config.localDigits) : ''
  })

  // Keeps the same object while the table is the same, so a new seed does not restart rule-only work.
  let lastRule: RuleTable | null = null
  const rule = computed<RuleTable | null>(() => {
    if (blocked.value) {
      lastRule = null
      return null
    }
    const table = toTable(partsFromSnapshot(options.snapshot()))
    if (!lastRule || !sameTable(lastRule, table)) lastRule = table
    return lastRule
  })

  const label = computed(() => (rule.value ? ruleLabel(rule.value) : ''))
  const rows = computed<Uint8Array[]>(() => options.grid.value)
  const lastRow = computed<Uint8Array | null>(() => {
    const all = options.grid.value
    return all.length ? all[all.length - 1] : null
  })

  /** What the rule table alone does not explain about the rows on the field. */
  const caveat = computed<string>(() => {
    if (options.hasRandomTemplates()) {
      return 'Templates with a random output count here by their stored value, so the field may not follow this table exactly.'
    }
    if (options.noise.value > 0) return 'The field is drawn with noise, so its rows may not follow this table exactly.'
    return ''
  })

  const previous = shallowRef<RuleSnapshot | null>(null)
  const lastChange = ref('')
  const changedBy = ref<Ca03Source | null>(null)
  const canUndo = computed(() => previous.value !== null)

  /** Makes `table` the current template rule at depth 1, keeping one step of undo. */
  function applyRule(table: RuleTable, name: string, source: Ca03Source): void {
    const parts = fromTable(table)
    const base = options.snapshot()
    const sameStates = table.k === base.stateCount
    previous.value = base
    options.applyRuleSnapshot({
      ...base,
      stateCount: table.k,
      mode: 'local',
      code: sameStates ? base.code : 0,
      totalisticRule: sameStates ? base.totalisticRule : undefined,
      localRule: parts.localRule,
      neighborhood: table.n,
      depth: 1,
      emissionRule: sameStates ? base.emissionRule : undefined,
      stochastic: undefined,
    })
    lastChange.value = `Applied ${name}.`
    changedBy.value = source
  }

  function undo(): void {
    const snapshot = previous.value
    if (!snapshot) return
    previous.value = null
    options.applyRuleSnapshot(snapshot)
    lastChange.value = 'Back to the previous rule.'
  }

  return {
    blocked,
    rule,
    label,
    rows,
    lastRow,
    caveat,
    canUndo,
    lastChange,
    changedBy,
    applyRule,
    undo,
    applySeed: options.applySeed,
    snapshot: options.snapshot,
  }
}

export type Ca03RuleApi = ReturnType<typeof useCa03Rule>
