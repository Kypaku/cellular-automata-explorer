// Rule passport: the equivalence class of a rule under reflection ρ and complement κ,
// and a short description built only from numbers that are already computed.
// ρ: f(x1..xn) → f(xn..x1). κ: the symbol map i → k−1−i applied to inputs and output
// (for k = 2, inversion). ρ and κ commute and are involutions, so the class is the orbit
// of {id, ρ, κ, ρκ}: one, two or four rules. canonicalRule in metrics.ts is a different
// thing — the orbit under all k! renamings of the symbols.

import type { FamousRule } from '../../types/ca'
import { famousRuleParts } from '../famousRules'
import { complementRule, mirrorRule, type Rule } from './metrics'
import { toTable, type RuleTable } from './rule'

export type Symmetry = 'identity' | 'mirror' | 'complement' | 'mirror + complement'

export interface ClassMember {
  table: number[]
  /** The transformations of the given rule that lead to this member; 'identity' marks the rule itself. */
  via: Symmetry[]
}

export interface EquivalenceClass {
  /** Distinct members by ascending rule number; the first one is the canonical representative. */
  members: ClassMember[]
  mirrorSelf: boolean
  complementSelf: boolean
}

/** Orders tables of one shape as rule numbers Σ t[p]·k^p: the last template is the top digit. */
export function compareRuleNumbers(a: readonly number[], b: readonly number[]): number {
  for (let i = a.length - 1; i >= 0; i--) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

const sameTable = (a: readonly number[], b: readonly number[]) => a.length === b.length && compareRuleNumbers(a, b) === 0

export function equivalenceClass(rule: RuleTable): EquivalenceClass {
  const full: Rule = { k: rule.k, n: rule.n, table: Array.from(rule.table), D: 1, mode: 'local' }
  const mirror = mirrorRule(full)
  const images: Array<[Symmetry, number[]]> = [
    ['identity', full.table],
    ['mirror', mirror.table],
    ['complement', complementRule(full).table],
    ['mirror + complement', complementRule(mirror).table],
  ]
  const members: ClassMember[] = []
  for (const [via, table] of images) {
    const found = members.find((member) => sameTable(member.table, table))
    if (found) found.via.push(via)
    else members.push({ table, via: [via] })
  }
  members.sort((a, b) => compareRuleNumbers(a.table, b.table))
  return {
    members,
    mirrorSelf: sameTable(images[1][1], full.table),
    complementSelf: sameTable(images[2][1], full.table),
  }
}

/** The rule number Σ t[p]·k^p in decimal while it stays below 2^53, like the code field; else null. */
export function ruleNumber(rule: RuleTable): string | null {
  if (rule.table.length * Math.log2(rule.k) > 53) return null
  let code = 0n
  for (let i = rule.table.length - 1; i >= 0; i--) code = code * BigInt(rule.k) + BigInt(rule.table[i])
  return code.toString()
}

/**
 * The gallery rule that lies in this class, preferring the rule itself. Reflection and
 * complement keep Wolfram's class, so an equivalent gallery rule tells the class too.
 */
export function galleryMatch(
  members: readonly ClassMember[], k: number, n: number, gallery: readonly FamousRule[],
): { rule: FamousRule; same: boolean } | null {
  let found: { rule: FamousRule; same: boolean } | null = null
  for (const rule of gallery) {
    if (rule.stateCount !== k || n !== 3) continue
    const table = toTable(famousRuleParts(rule)).table
    const member = members.find((m) => sameTable(m.table, table))
    if (!member) continue
    const same = member.via.includes('identity')
    if (same) return { rule, same }
    found ??= { rule, same }
  }
  return found
}

/** What the description is built from; any part may be missing when it was not computed. */
export interface PassportFacts {
  /** Labels of the class members, the current rule included, with `current` its index. */
  memberLabels: string[]
  current: number
  /** Whether the labels are rule numbers (short enough to list in a sentence). */
  numbered: boolean
  mirrorSelf: boolean
  complementSelf: boolean
  /** Outer-cell sensitivity (not Wuensche's Z): 1 — permutive in that cell, 0 — the cell is ignored. */
  edges: { left: number; right: number }
  surjectivity: { surjective: boolean; injective: boolean } | null
  /** The famous-rules gallery entry of this class, if any. */
  gallery: { name: string; wolframClass: number; same: boolean } | null
}

/** The facts of a passport task result, with the gallery match found on the page. */
export function passportFacts(
  result: {
    members: ReadonlyArray<{ label: string; number: string | null; via: readonly Symmetry[] }>
    mirrorSelf: boolean
    complementSelf: boolean
    edges: { left: number; right: number }
    surjectivity: { surjective: boolean; injective: boolean } | { tooLarge: string }
  },
  gallery: { rule: FamousRule; same: boolean } | null,
): PassportFacts {
  return {
    memberLabels: result.members.map((member) => member.label),
    current: Math.max(0, result.members.findIndex((member) => member.via.includes('identity'))),
    numbered: result.members.every((member) => member.number !== null),
    mirrorSelf: result.mirrorSelf,
    complementSelf: result.complementSelf,
    edges: result.edges,
    surjectivity: 'surjective' in result.surjectivity ? result.surjectivity : null,
    gallery: gallery && { name: gallery.rule.name, wolframClass: gallery.rule.wolframClass, same: gallery.same },
  }
}

/** One or two English sentences; every clause follows from a number in `facts`. */
export function describePassport(facts: PassportFacts): string {
  const parts: string[] = []
  const s = facts.surjectivity
  if (s) parts.push(s.injective ? 'reversible' : s.surjective ? 'surjective, not reversible' : 'not surjective')
  const { left, right } = facts.edges
  if (left === 1 && right === 1) parts.push('permutive on both sides')
  else if (left === 1) parts.push('left-permutive')
  else if (right === 1) parts.push('right-permutive')
  if (left === 0 && right === 0) parts.push('ignores both outer cells')
  else if (left === 0) parts.push('ignores its leftmost cell')
  else if (right === 0) parts.push('ignores its rightmost cell')
  if (facts.mirrorSelf && facts.complementSelf) parts.push('left-right symmetric and self-complementary')
  else if (facts.mirrorSelf) parts.push('left-right symmetric')
  else if (facts.complementSelf) parts.push('self-complementary')
  const others = facts.memberLabels.filter((_, i) => i !== facts.current)
  if (!others.length) parts.push('alone in its class')
  else if (facts.numbered) {
    const numbers = others.map((label) => label.replace(/^rule /, ''))
    parts.push(`equivalent to rule${numbers.length > 1 ? 's' : ''} ${numbers.join(', ')}`)
  } else parts.push(`equivalent to ${others.length} other rule${others.length > 1 ? 's' : ''}`)
  if (facts.current !== 0 && facts.numbered) parts.push(`canonical form ${facts.memberLabels[0]}`)
  const first = parts.join('; ')
  const sentences = [`${first[0].toUpperCase()}${first.slice(1)}.`]
  const g = facts.gallery
  if (g) {
    sentences.push(g.same
      ? `Wolfram class ${g.wolframClass} in the famous-rules gallery.`
      : `Wolfram class ${g.wolframClass}, as its equivalent ${g.name} in the famous-rules gallery.`)
  }
  return sentences.join(' ')
}
