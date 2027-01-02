// Pure encoding / parsing of a "link to a rule": everything that determines
// the on-screen space-time diagram, written into the URL hash, e.g.
//
//   #v=1&s=2&m=local&r=110&n=3&d=1&init=single&w=401&h=220
//
// Keys (format version 1):
//   v      format version (always 1)
//   s      number of states (2..MAX_STATE_COUNT)
//   m      rule mode: totalistic | local | descendants
//   n, d   totalistic/local: cells read per row (3, 5, 7) and previous rows (1..MAX_DEPTH)
//   r      totalistic or local rule code while it fits in a JS number exactly
//   rule   the rule as its digit string, used instead of `r` for huge rule spaces
//          (local: localCodeExceedsSafeInteger, totalistic: totalisticCodeExceedsSafeInteger,
//          where the digit at index `sum` is the output for that neighbor sum);
//          trailing 0s are dropped
//   st     local: templates drawn at random, "index:states" pairs, e.g. st=6:10,7:12
//   e      descendants: emission rule string
//   c, f   descendants: collision mode (sum | random | fixed) and the fixed state
//   energy descendants: initial energy per live cell; present = energy mode on
//   init   single | random | custom; seed = the custom initial row (custom only), digits or repeats: (01), (01*10)
//   w, h   diagram width (cells) and height (rows)
//   noise  probability (0..1) that a cell ignores the rule on each step; omitted when 0
//
// No Vue, no DOM: the composable reads/writes `location.hash`, this module only
// turns state into a string and back, rejecting anything malformed.

import { CA_WIDTH } from '../constants/ca'
import {
  MAX_DEPTH,
  MAX_STATE_COUNT,
  canMaterializeLocal,
  codeToLocalRule,
  emissionDigits,
  getConfig,
  localCodeExceedsSafeInteger,
  localRuleToCode,
  padRight,
  stateDigitFromCharCode,
  normalizeTotalisticRule,
  totalisticCodeExceedsSafeInteger,
  totalisticCodeStringToRule,
  totalisticCodeToRule,
  totalisticMaxString,
  totalisticRuleToCodeString,
  DEFAULT_COLLISION_FIXED,
  DEFAULT_COLLISION_MODE,
} from './caMath'
import { normalizeSeed } from './caSeedPattern'
import type { CollisionMode, InitMode, RuleMode } from '../types/ca'

/** Current share-link format version (`v=` key). */
export const SHARE_LINK_VERSION = 1

/** Values a link falls back to for keys it leaves out. */
export const SHARE_LINK_DEFAULTS = {
  neighborhood: 3,
  depth: 1,
  init: 'single' as InitMode,
  width: CA_WIDTH,
  height: 220,
  noise: 0,
  initialEnergy: 10,
}

/** Bounds a link may ask for (wider than the sliders, but not enough to hang the page). */
export const SHARE_LINK_LIMITS = {
  minWidth: 11,
  maxWidth: 5000,
  minHeight: 40,
  maxHeight: 5000,
  /**
   * Cells in the whole diagram (w x h). Each cell is 3x3 canvas pixels and is
   * drawn with its own fillRect, so 5000 x 5000 would mean a 15000 x 15000 px
   * (900 MB) canvas and 25M draw calls on opening a link; 2M cells is about
   * 4x the largest slider diagram (801 x 640).
   */
  maxCells: 2000000,
  maxInitialEnergy: 1000000,
}

/** Everything that defines the diagram, as carried by a share link. */
export interface ShareLinkState {
  stateCount: number
  mode: RuleMode
  /** Totalistic/local: cells read per row (3, 5 or 7). */
  neighborhood: number
  /** Totalistic/local: previous rows the rule reads. */
  depth: number
  /** Totalistic: the rule code (0 in other modes, and 0 when `totalisticRule` holds the rule). */
  code: number
  /**
   * Totalistic, only when codes exceed 2^53 (totalisticCodeExceedsSafeInteger):
   * the rule as its digit table, padded to full length; '' otherwise.
   */
  totalisticRule: string
  /** Local: the rule digit string, padded to full length when it can be materialized ('' in other modes). */
  localRule: string
  /** Local: neighborhood index → the states its output is drawn from at random (null = deterministic). */
  stochastic: Record<string, string> | null
  /** Descendants: the emission rule, padded to full length ('' in other modes). */
  emissionRule: string
  collisionMode: CollisionMode
  collisionFixed: number
  /** Descendants: initial energy per live cell when energy mode is on, otherwise null. */
  energy: number | null
  init: InitMode
  /** Custom initial row ('' unless init is 'custom'). */
  seed: string
  width: number
  height: number
  noise: number
}

export type ShareLinkParse =
  | { kind: 'none' }
  | { kind: 'ok'; state: ShareLinkState }
  | { kind: 'invalid'; error: string }

const RULE_MODES: readonly RuleMode[] = ['totalistic', 'local', 'descendants']
const INIT_MODES: readonly InitMode[] = ['single', 'random', 'custom']
const COLLISION_MODES: readonly CollisionMode[] = ['sum', 'random', 'fixed']

function trimTrailingZeros(text: string): string {
  const trimmed = text.replace(/0+$/, '')
  return trimmed === '' ? '0' : trimmed
}

/** Serializes a code so that `Number()` reads back exactly the same double. */
function codeToString(code: number): string {
  return String(code)
}

/**
 * Encodes the diagram-defining state as a hash body (without the leading '#').
 * Keys always come in the same order, so equal states give equal strings.
 */
export function encodeShareLink(state: ShareLinkState): string {
  const parts: [string, string][] = [
    ['v', String(SHARE_LINK_VERSION)],
    ['s', String(state.stateCount)],
    ['m', state.mode],
  ]
  if (state.mode === 'descendants') {
    parts.push(['e', state.emissionRule || '0'])
    parts.push(['c', state.collisionMode])
    if (state.collisionMode === 'fixed') {
      parts.push(['f', String(state.collisionFixed)])
    }
    if (state.energy !== null) {
      parts.push(['energy', String(state.energy)])
    }
  } else {
    if (state.mode === 'totalistic') {
      if (totalisticCodeExceedsSafeInteger(state.stateCount, state.neighborhood, state.depth)) {
        const table = state.totalisticRule
          ? normalizeTotalisticRule(state.totalisticRule, state.stateCount, state.neighborhood, state.depth)
          : totalisticCodeToRule(state.code, state.stateCount, state.neighborhood, state.depth)
        parts.push(['rule', trimTrailingZeros(table)])
      } else {
        parts.push(['r', codeToString(state.code)])
      }
    } else if (localCodeExceedsSafeInteger(state.stateCount, state.neighborhood, state.depth)) {
      parts.push(['rule', trimTrailingZeros(state.localRule)])
    } else {
      parts.push(['r', codeToString(localRuleToCode(state.localRule, state.stateCount, state.neighborhood, state.depth))])
    }
    parts.push(['n', String(state.neighborhood)])
    parts.push(['d', String(state.depth)])
    if (state.mode === 'local' && state.stochastic) {
      const entries = Object.keys(state.stochastic)
        .map(Number)
        .sort((a, b) => a - b)
        .map((index) => `${index}:${state.stochastic![String(index)]}`)
      if (entries.length > 0) {
        parts.push(['st', entries.join(',')])
      }
    }
  }
  parts.push(['init', state.init])
  if (state.init === 'custom') {
    parts.push(['seed', state.seed])
  }
  parts.push(['w', String(state.width)])
  parts.push(['h', String(state.height)])
  if (state.noise > 0) {
    parts.push(['noise', String(state.noise)])
  }
  return parts.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')
}

class ShareLinkError extends Error {}

function fail(message: string): never {
  throw new ShareLinkError(message)
}

/** Splits `a=1&b=2` into a map (last value wins). Values are URI-decoded; '+' stays a plus. */
function splitParams(body: string): Map<string, string> {
  const params = new Map<string, string>()
  for (const piece of body.split('&')) {
    if (piece === '') {
      continue
    }
    const eq = piece.indexOf('=')
    const key = eq < 0 ? piece : piece.slice(0, eq)
    const raw = eq < 0 ? '' : piece.slice(eq + 1)
    let value: string
    try {
      value = decodeURIComponent(raw)
    } catch {
      fail(`"${key}" is not valid URL encoding`)
    }
    params.set(key, value)
  }
  return params
}

function parseIntIn(params: Map<string, string>, key: string, min: number, max: number, fallback?: number): number {
  const raw = params.get(key)
  if (raw === undefined || raw === '') {
    if (fallback === undefined) {
      fail(`"${key}" is missing`)
    }
    return fallback
  }
  if (!/^\d+$/.test(raw)) {
    fail(`"${key}" must be a whole number`)
  }
  const value = Number(raw)
  if (value < min || value > max) {
    fail(`"${key}" must be between ${min} and ${max}`)
  }
  return value
}

function parseChoice<T extends string>(params: Map<string, string>, key: string, choices: readonly T[], fallback?: T): T {
  const raw = params.get(key)
  if (raw === undefined || raw === '') {
    if (fallback === undefined) {
      fail(`"${key}" is missing`)
    }
    return fallback
  }
  if (!(choices as readonly string[]).includes(raw)) {
    fail(`"${key}" must be one of ${choices.join(', ')}`)
  }
  return raw as T
}

/** A rule code: a non-negative integer, possibly written in exponent form for huge totalistic spaces. */
function parseCode(raw: string, max: number, key: string): number {
  if (!/^\d+(\.\d+)?(e\+?\d+)?$/i.test(raw)) {
    fail(`"${key}" must be a non-negative whole number`)
  }
  const value = Number(raw)
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    fail(`"${key}" must be a non-negative whole number`)
  }
  if (value > max) {
    fail(`"${key}" is larger than the largest code (${max})`)
  }
  return value
}

/** Checks that `text` only holds state digits valid for `states` and is at most `maxLen` long. */
function parseStateString(text: string, states: number, maxLen: number, key: string): string {
  if (text.length === 0) {
    fail(`"${key}" is empty`)
  }
  if (text.length > maxLen) {
    fail(`"${key}" is longer than ${maxLen} digits`)
  }
  for (let i = 0; i < text.length; i++) {
    const digit = stateDigitFromCharCode(text.charCodeAt(i))
    if (digit < 0 || digit >= states) {
      fail(`"${key}" has a digit that is not one of the ${states} states`)
    }
  }
  return text.toLowerCase()
}

/** The custom initial row: state digits, or the bracket notation of caSeedPattern. */
function parseSeedText(text: string, states: number, width: number): string {
  if (!text.includes('(')) {
    return parseStateString(text, states, width, 'seed')
  }
  if (normalizeSeed(text, width, states) !== text.toLowerCase()) {
    fail('"seed" is not a row of state digits and repeats such as (01) or (01*10)')
  }
  return text.toLowerCase()
}

function parseStochastic(raw: string, states: number, localDigits: number): Record<string, string> | null {
  const options: Record<string, string> = {}
  for (const entry of raw.split(',')) {
    const match = /^(\d+):([0-9a-z]+)$/i.exec(entry)
    if (!match) {
      fail('"st" must be index:states pairs, e.g. 6:10,7:12')
    }
    const index = Number(match[1])
    // Past 2^53 the index is rounded (and String() would write it as 1e+26).
    if (!Number.isSafeInteger(index) || index >= localDigits) {
      fail(`"st" index ${index} is outside the rule table`)
    }
    // A JSON list may repeat states as weights ([0, 0, 1]), so no length cap.
    const choices = parseStateString(match[2], states, Infinity, 'st')
    if (choices.length < 2) {
      fail('"st" needs at least two states per template')
    }
    options[String(index)] = choices
  }
  return Object.keys(options).length > 0 ? options : null
}

function parseNoise(raw: string | undefined): number {
  if (raw === undefined || raw === '') {
    return SHARE_LINK_DEFAULTS.noise
  }
  if (!/^\d*\.?\d+(e-?\d+)?$/i.test(raw)) {
    fail('"noise" must be a number between 0 and 1')
  }
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    fail('"noise" must be a number between 0 and 1')
  }
  return value
}

function parseParams(params: Map<string, string>): ShareLinkState {
  const version = params.get('v')
  if (version === undefined || version === '') {
    fail('the format version "v" is missing')
  }
  if (version !== String(SHARE_LINK_VERSION)) {
    fail(`unsupported link version v=${version} (this build reads v=${SHARE_LINK_VERSION})`)
  }
  const stateCount = parseIntIn(params, 's', 2, MAX_STATE_COUNT)
  const mode = parseChoice(params, 'm', RULE_MODES)

  let neighborhood: number = SHARE_LINK_DEFAULTS.neighborhood
  let depth: number = SHARE_LINK_DEFAULTS.depth
  let code = 0
  let totalisticRule = ''
  let localRule = ''
  let stochastic: Record<string, string> | null = null
  let emissionRule = ''
  let collisionMode: CollisionMode = DEFAULT_COLLISION_MODE
  let collisionFixed = DEFAULT_COLLISION_FIXED
  let energy: number | null = null

  if (mode === 'descendants') {
    const digits = emissionDigits(stateCount)
    emissionRule = padRight(parseStateString(params.get('e') ?? '', stateCount, digits, 'e'), digits)
    collisionMode = parseChoice(params, 'c', COLLISION_MODES, DEFAULT_COLLISION_MODE)
    collisionFixed = collisionMode === 'fixed' ? parseIntIn(params, 'f', 0, stateCount - 1) : DEFAULT_COLLISION_FIXED
    if (params.has('energy')) {
      energy = parseIntIn(params, 'energy', 1, SHARE_LINK_LIMITS.maxInitialEnergy)
    }
  } else {
    const n = parseIntIn(params, 'n', 3, 7, SHARE_LINK_DEFAULTS.neighborhood)
    if (n !== 3 && n !== 5 && n !== 7) {
      fail('"n" must be 3, 5 or 7')
    }
    neighborhood = n
    depth = parseIntIn(params, 'd', 1, MAX_DEPTH, SHARE_LINK_DEFAULTS.depth)
    const config = getConfig(stateCount, neighborhood, depth)
    if (mode === 'totalistic') {
      const ruleText = params.get('rule')
      const raw = params.get('r')
      const huge = totalisticCodeExceedsSafeInteger(stateCount, neighborhood, depth)
      if (ruleText !== undefined && ruleText !== '') {
        const table = padRight(parseStateString(ruleText, stateCount, config.totalisticDigits, 'rule'), config.totalisticDigits)
        if (huge) {
          totalisticRule = table
        } else {
          code = Number(totalisticRuleToCodeString(table, stateCount, neighborhood, depth))
        }
      } else if (raw === undefined || raw === '') {
        fail('"r" or "rule" (the totalistic rule) is missing')
      } else if (!huge) {
        code = parseCode(raw, config.totalisticMax, 'r')
      } else if (/^\d+$/.test(raw)) {
        // An exact decimal code past 2^53: read it digit for digit. Longer than
        // the largest code means larger; checked first, as BigInt() of a
        // megabyte of digits takes about a second.
        const maxText = totalisticMaxString(stateCount, neighborhood, depth)
        const digits = raw.replace(/^0+(?=\d)/, '')
        if (digits.length > maxText.length || BigInt(digits) > BigInt(maxText)) {
          fail(`"r" is larger than the largest code (${maxText})`)
        }
        totalisticRule = totalisticCodeStringToRule(raw, stateCount, neighborhood, depth) as string
      } else {
        // Older links wrote such codes in exponent form; their low digits are already lost.
        const value = parseCode(raw, config.totalisticMax, 'r')
        const maxText = totalisticMaxString(stateCount, neighborhood, depth)
        // The numeric maximum can round up to the first code outside the range.
        if (BigInt(value) > BigInt(maxText)) {
          fail(`"r" is larger than the largest code (${maxText})`)
        }
        totalisticRule = totalisticCodeToRule(value, stateCount, neighborhood, depth)
      }
    } else {
      const ruleText = params.get('rule')
      const raw = params.get('r')
      if (ruleText !== undefined && ruleText !== '') {
        const clean = parseStateString(ruleText, stateCount, config.localDigits, 'rule')
        localRule = canMaterializeLocal(config) ? padRight(clean, config.localDigits) : clean
      } else if (raw !== undefined && raw !== '') {
        if (localCodeExceedsSafeInteger(stateCount, neighborhood, depth)) {
          fail('this rule space is too large for a numeric "r"; use "rule" with the digit string')
        }
        localRule = codeToLocalRule(parseCode(raw, Math.pow(stateCount, config.localDigits) - 1, 'r'), stateCount, neighborhood, depth)
      } else {
        fail('"r" or "rule" (the local rule) is missing')
      }
      const st = params.get('st')
      if (st !== undefined && st !== '') {
        stochastic = parseStochastic(st, stateCount, config.localDigits)
      }
    }
  }

  const init = parseChoice(params, 'init', INIT_MODES, SHARE_LINK_DEFAULTS.init)
  const width = parseIntIn(params, 'w', SHARE_LINK_LIMITS.minWidth, SHARE_LINK_LIMITS.maxWidth, SHARE_LINK_DEFAULTS.width)
  const height = parseIntIn(params, 'h', SHARE_LINK_LIMITS.minHeight, SHARE_LINK_LIMITS.maxHeight, SHARE_LINK_DEFAULTS.height)
  if (width * height > SHARE_LINK_LIMITS.maxCells) {
    fail(`the diagram is too large (${width} x ${height} cells; at most ${SHARE_LINK_LIMITS.maxCells} in a link)`)
  }
  let seed = ''
  if (init === 'custom') {
    const rawSeed = params.get('seed')
    seed = rawSeed === undefined || rawSeed === '' ? '' : parseSeedText(rawSeed, stateCount, width)
  }
  const noise = parseNoise(params.get('noise'))

  return {
    stateCount,
    mode,
    neighborhood,
    depth,
    code,
    totalisticRule,
    localRule,
    stochastic,
    emissionRule,
    collisionMode,
    collisionFixed,
    energy,
    init,
    seed,
    width,
    height,
    noise,
  }
}

/**
 * Parses a URL hash (with or without the leading '#').
 * - `none`: the hash is empty or does not look like a rule link (no `v=`/`s=`/`m=` key),
 *   so it is left alone without a warning;
 * - `invalid`: it looks like a rule link but something is malformed, out of range,
 *   missing or of an unknown version — `error` says what;
 * - `ok`: a fully validated state.
 */
export function parseShareLink(hash: string): ShareLinkParse {
  const body = hash.startsWith('#') ? hash.slice(1) : hash
  if (body.trim() === '') {
    return { kind: 'none' }
  }
  try {
    const params = splitParams(body)
    if (!params.has('v') && !params.has('s') && !params.has('m')) {
      return { kind: 'none' }
    }
    return { kind: 'ok', state: parseParams(params) }
  } catch (error) {
    if (error instanceof ShareLinkError) {
      return { kind: 'invalid', error: error.message }
    }
    return { kind: 'invalid', error: String(error) }
  }
}
