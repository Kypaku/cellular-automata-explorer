// Tests for the rule link in the URL hash (utils/caShareLink): encoding,
// strict parsing and round-trips for every rule mode.
import { describe, expect, it } from 'vitest'
import {
  SHARE_LINK_DEFAULTS,
  encodeShareLink,
  parseShareLink,
  type ShareLinkState,
} from '../src/utils/caShareLink'
import { codeToLocalRule, getConfig, localCodeExceedsSafeInteger, randomLocalRule } from '../src/utils/caMath'

function state(overrides: Partial<ShareLinkState>): ShareLinkState {
  return {
    stateCount: 2,
    mode: 'local',
    neighborhood: 3,
    depth: 1,
    code: 0,
    localRule: '',
    stochastic: null,
    emissionRule: '',
    collisionMode: 'sum',
    collisionFixed: 1,
    energy: null,
    init: 'single',
    seed: '',
    width: 401,
    height: 220,
    noise: 0,
    ...overrides,
  }
}

function parsed(hash: string): ShareLinkState {
  const result = parseShareLink(hash)
  if (result.kind !== 'ok') {
    throw new Error(`expected a valid link, got ${JSON.stringify(result)}`)
  }
  return result.state
}

function roundTrip(input: ShareLinkState): ShareLinkState {
  return parsed(`#${encodeShareLink(input)}`)
}

describe('share link (caShareLink)', () => {
  it('writes elementary rule 110 as a short readable hash', () => {
    const rule110 = state({ localRule: codeToLocalRule(110, 2) })
    expect(encodeShareLink(rule110)).toBe('v=1&s=2&m=local&r=110&n=3&d=1&init=single&w=401&h=220')
    expect(parsed('#v=1&s=2&m=local&r=110&n=3&d=1&init=single&w=401&h=220')).toEqual(rule110)
  })

  it('round-trips totalistic rules, including neighborhood, depth, noise and a custom seed', () => {
    const input = state({
      stateCount: 3,
      mode: 'totalistic',
      code: 1635,
      neighborhood: 5,
      depth: 2,
      init: 'custom',
      seed: '0012021',
      width: 301,
      height: 500,
      noise: 0.001,
    })
    expect(roundTrip(input)).toEqual(input)
  })

  it('round-trips a totalistic code too large for an exact integer', () => {
    const config = getConfig(5, 7, 8)
    const input = state({ stateCount: 5, mode: 'totalistic', code: config.totalisticMax, neighborhood: 7, depth: 8 })
    expect(Number.isSafeInteger(input.code)).toBe(false)
    expect(encodeShareLink(input)).toContain('e%2B')
    expect(roundTrip(input).code).toBe(input.code)
  })

  it('round-trips local rules given by code, with random-choice templates', () => {
    const input = state({
      stateCount: 3,
      localRule: codeToLocalRule(7625597484986, 3),
      stochastic: { '6': '10', '13': '012' },
      init: 'random',
    })
    expect(roundTrip(input)).toEqual(input)
    expect(encodeShareLink(input)).toContain('st=6%3A10%2C13%3A012')
  })

  it('writes a huge local rule as its digit string, trailing zeros dropped', () => {
    expect(localCodeExceedsSafeInteger(4)).toBe(true)
    const rule = `${randomLocalRule(4).slice(0, 60)}1000`
    const input = state({ stateCount: 4, localRule: rule })
    const hash = encodeShareLink(input)
    expect(hash).toContain(`rule=${rule.slice(0, 61)}&`)
    expect(hash).not.toMatch(/(^|&)r=/)
    expect(roundTrip(input)).toEqual(input)
  })

  it('keeps an unmaterializable local rule as typed (no padding)', () => {
    const config = getConfig(5, 7, 2)
    expect(config.localDigits).toBeGreaterThan(200000)
    const input = state({ stateCount: 5, neighborhood: 7, depth: 2, localRule: '0123401234' })
    expect(roundTrip(input).localRule).toBe('0123401234')
  })

  it('round-trips descendants rules with collision mode and energy', () => {
    const input = state({
      stateCount: 4,
      mode: 'descendants',
      emissionRule: '120301230',
      collisionMode: 'fixed',
      collisionFixed: 2,
      energy: 25,
    })
    const out = roundTrip(input)
    expect(out).toEqual(input)
    const plain = roundTrip(state({ stateCount: 3, mode: 'descendants', emissionRule: '111222', collisionMode: 'random' }))
    expect(plain.energy).toBeNull()
    expect(plain.collisionMode).toBe('random')
  })

  it('fills documented defaults for optional keys of a partial hash', () => {
    const out = parsed('v=1&s=2&m=totalistic&r=6')
    expect(out).toMatchObject({
      stateCount: 2,
      mode: 'totalistic',
      code: 6,
      neighborhood: SHARE_LINK_DEFAULTS.neighborhood,
      depth: SHARE_LINK_DEFAULTS.depth,
      init: SHARE_LINK_DEFAULTS.init,
      width: SHARE_LINK_DEFAULTS.width,
      height: SHARE_LINK_DEFAULTS.height,
      noise: 0,
    })
    // a short local rule string is padded to its full table
    expect(parsed('#v=1&s=2&m=local&rule=0111').localRule).toBe('01110000')
  })

  it('rejects a partial hash that lacks the rule itself', () => {
    for (const hash of ['#v=1', '#v=1&s=2', '#v=1&s=2&m=local', '#v=1&s=3&m=totalistic&n=3', '#s=2&m=local&r=110']) {
      expect(parseShareLink(hash).kind).toBe('invalid')
    }
  })

  it('rejects unknown versions with a clear message', () => {
    const result = parseShareLink('#v=2&s=2&m=local&r=110')
    expect(result).toEqual({ kind: 'invalid', error: expect.stringContaining('v=2') })
  })

  it('ignores hashes that are not rule links', () => {
    for (const hash of ['', '#', '#top', '#section-2', '#foo=bar']) {
      expect(parseShareLink(hash)).toEqual({ kind: 'none' })
    }
  })

  it('rejects garbage and out-of-range values without throwing', () => {
    const bad = [
      '#v=1&s=1&m=local&r=1',
      '#v=1&s=99&m=local&r=1',
      '#v=1&s=2&m=magic&r=1',
      '#v=1&s=2&m=local&r=256',
      '#v=1&s=2&m=local&r=-1',
      '#v=1&s=2&m=local&r=1.5',
      '#v=1&s=2&m=local&r=abc',
      '#v=1&s=2&m=local&rule=0120',
      '#v=1&s=2&m=local&rule=012345678',
      '#v=1&s=2&m=local&r=110&n=4',
      '#v=1&s=2&m=local&r=110&d=9',
      '#v=1&s=2&m=local&r=110&w=5',
      '#v=1&s=2&m=local&r=110&h=999999',
      '#v=1&s=2&m=local&r=110&init=center',
      '#v=1&s=2&m=local&r=110&init=custom&seed=0102',
      '#v=1&s=2&m=local&r=110&noise=2',
      '#v=1&s=2&m=local&r=110&noise=NaN',
      '#v=1&s=2&m=local&r=110&st=9:01',
      '#v=1&s=2&m=local&r=110&st=1:1',
      '#v=1&s=2&m=local&r=110&st=junk',
      '#v=1&s=4&m=local&r=12345',
      '#v=1&s=3&m=descendants&e=1112223',
      '#v=1&s=3&m=descendants&e=111222&c=fixed&f=3',
      '#v=1&s=3&m=descendants&e=111222&energy=0',
      '#v=1&s=2&m=local&r=%E0%A4%A',
      '#v=1&&&s=2&m=local&r=1e400',
    ]
    for (const hash of bad) {
      const result = parseShareLink(hash)
      expect(result.kind, hash).toBe('invalid')
    }
  })

  it('normalizes upper-case state digits', () => {
    expect(parsed('#v=1&s=12&m=descendants&e=AB').emissionRule.slice(0, 2)).toBe('ab')
  })
})
