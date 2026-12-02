// Pure, non-reactive helpers backing useRuleTags: localStorage (de)serialization,
// id generation, record normalization and rule identity/name derivation.
import type { RuleParts, RuleSnapshot, TaggedRule } from '../types/ca'
import { partsFromSnapshot, totalisticCodeText } from '../utils/caMath'
import { trySetItem } from './useStorageWarning'

export const TAGS_STORAGE_KEY = 'ca-rule-tags'
export const RULES_STORAGE_KEY = 'ca-tagged-rules'

let uidCounter = 0
// Random part: two tabs share localStorage and each starts its counter at 0.
const tabTag = Math.random().toString(36).slice(2, 8)
export function nextId(): string {
  uidCounter += 1
  return `${Date.now()}-${uidCounter}-${tabTag}`
}

export function loadJSON(key: string, fallback: unknown[]): unknown[] {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) {
      return fallback
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : fallback
  } catch {
    return fallback
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    trySetItem(key, JSON.stringify(value))
  } catch {
    // ignore serialization errors (circular refs, etc.) - the storage warning
    // only concerns localStorage.setItem itself
  }
}

export function normalizeRule(rule: unknown): TaggedRule | null {
  if (!rule || typeof rule !== 'object') {
    return null
  }
  const candidate = rule as Partial<TaggedRule>
  if (!candidate.snapshot || typeof candidate.snapshot !== 'object') {
    return null
  }
  return {
    id: typeof candidate.id === 'string' ? candidate.id : nextId(),
    name: typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name : 'rule',
    signature: candidate.snapshot.stochastic
      ? signatureOf(partsFromSnapshot(candidate.snapshot))
      : typeof candidate.signature === 'string' ? candidate.signature : null,
    tags: Array.isArray(candidate.tags) ? candidate.tags.filter((t): t is string => typeof t === 'string') : [],
    snapshot: candidate.snapshot,
    createdAt: typeof candidate.createdAt === 'number' ? candidate.createdAt : Date.now(),
  }
}

/** Canonical string identifying "the same rule" regardless of init/seed/height. */
export function signatureOf(parts: RuleParts & Pick<Partial<RuleSnapshot>, 'stochastic'>): string {
  if (parts.mode === 'descendants') {
    return `${parts.stateCount}|descendants|${parts.emissionRule || ''}|${parts.collisionMode || 'sum'}|${parts.collisionFixed ?? 0}`
  }
  // The neighborhood/depth suffix is appended only when it differs from the
  // classic 3-cell single-row rule, so signatures saved before those features
  // existed stay valid.
  const shape = shapeSuffix(parts)
  const options = parts.stochastic?.rule === parts.localRule ? parts.stochastic.options : null
  const entries = Object.entries(options || {}).sort(([a], [b]) => Number(a) - Number(b))
  const stochastic = entries.length ? `|stochastic|${JSON.stringify(entries)}` : ''
  return parts.mode === 'totalistic'
    ? `${parts.stateCount}|totalistic|${totalisticPartsCode(parts)}${shape}`
    : `${parts.stateCount}|local|${parts.localRule}${shape}${stochastic}`
}

/**
 * Exact decimal totalistic code: the plain `code` for codes that fit a double
 * (so existing signatures stay the same), computed from the digit table for
 * rules stored as `totalisticRule`.
 */
function totalisticPartsCode(parts: RuleParts): string {
  return totalisticCodeText(parts.code, parts.totalisticRule, parts.stateCount)
}

/** `|neighborhood|depth` suffix, empty for the default 3-cell / 1-row shape. */
function shapeSuffix(parts: RuleParts): string {
  const neighborhood = parts.neighborhood ?? 3
  const depth = parts.depth ?? 1
  return neighborhood === 3 && depth === 1 ? '' : `|${neighborhood}|${depth}`
}

export function defaultRuleName(parts: RuleParts): string {
  if (parts.mode === 'descendants') {
    const collision = parts.collisionMode === 'fixed' ? `fixed ${parts.collisionFixed ?? 0}` : parts.collisionMode || 'sum'
    return `${parts.stateCount} states, descendants ${parts.emissionRule || ''} (${collision})`
  }
  const neighborhood = parts.neighborhood ?? 3
  const depth = parts.depth ?? 1
  const shape = neighborhood === 3 && depth === 1 ? '' : `, ${neighborhood} cells x ${depth} rows`
  return parts.mode === 'totalistic'
    ? `${parts.stateCount} states, totalistic ${totalisticPartsCode(parts)}${shape}`
    : `${parts.stateCount} states, local ${parts.localRule}${shape}`
}
