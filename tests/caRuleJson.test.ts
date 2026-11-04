// Tests for the JSON view of local CA rules: buildRuleJson / parseRuleJson and
// the helpers around them (pattern formatting, wildcards, row separators,
// stochastic options, template mirroring, truncation).

import { describe, expect, it } from 'vitest'
import {
  buildRuleJson,
  formatRulePattern,
  mirrorTemplateIndex,
  parseRuleJson,
  parseRuleJsonPatch,
  RULE_JSON_ANY,
  RULE_JSON_MAX_ENTRIES,
  RULE_JSON_ROW_SEPARATOR,
  stochasticTable,
  validProbabilityCells,
} from '../src/utils/caRuleJson'
import { getConfig } from '../src/utils/caMath'

describe('validProbabilityCells', () => {
  it('drops cells containing states removed by a state-count reduction', () => {
    const cells = ['20', '10', '121', '01', '10']
    expect(validProbabilityCells(cells, 3)).toEqual(['20', '10', '121', '01'])
    expect(validProbabilityCells(cells, 2)).toEqual(['10', '01'])
    expect(cells).toEqual(['20', '10', '121', '01', '10'])
  })

  it('keeps probability weights and validates letter states and malformed picks', () => {
    expect(validProbabilityCells(['110', 'a0', 'A0', 'b0', '', '1', '?0', '💡0'], 11))
      .toEqual(['110', 'a0', 'A0'])
  })
})

describe('formatRulePattern', () => {
  it('formats a depth-1 pattern as plain base-N digits', () => {
    expect(formatRulePattern(0, getConfig(2, 3, 1))).toBe('000')
    expect(formatRulePattern(5, getConfig(2, 3, 1))).toBe('101')
    expect(formatRulePattern(5, getConfig(3, 3, 1))).toBe('012')
    expect(formatRulePattern(22, getConfig(2, 5, 1))).toBe('10110')
  })

  it('groups a multi-row pattern with the row separator', () => {
    const config = getConfig(3, 3, 2)
    expect(formatRulePattern(416, config)).toBe(['120', '102'].join(RULE_JSON_ROW_SEPARATOR))
    expect(formatRulePattern(0, config)).toBe('000/000')
  })

  it('adds no separator to a single-row pattern', () => {
    expect(formatRulePattern(22, getConfig(2, 5, 1))).not.toContain(RULE_JSON_ROW_SEPARATOR)
  })
})

describe('mirrorTemplateIndex', () => {
  it('mirrors every row in place and keeps the row order', () => {
    expect(mirrorTemplateIndex(35, getConfig(2, 3, 2))).toBe(14) // 100/011 -> 001/110
    expect(mirrorTemplateIndex(63, getConfig(2, 3, 2))).toBe(63) // 111/111 is a palindrome
    expect(mirrorTemplateIndex(22, getConfig(2, 5, 1))).toBe(13) // 10110 -> 01101
    expect(mirrorTemplateIndex(416, getConfig(3, 3, 2))).toBe(208) // 120/102 -> 021/201
  })

  it('is its own inverse', () => {
    const config = getConfig(2, 3, 2)
    for (const index of [0, 1, 2, 5, 21, 35, 42, 63]) {
      expect(mirrorTemplateIndex(mirrorTemplateIndex(index, config), config)).toBe(index)
    }
  })
})

describe('buildRuleJson / parseRuleJson round trips', () => {
  it('round-trips a 2-state neighborhood-3 rule', () => {
    const rule = '01101110'
    const built = buildRuleJson(rule, 2)
    expect(built.supported).toBe(true)
    expect(built.truncated).toBe(false)
    expect(built.total).toBe(5)
    const parsed = parseRuleJson(built.text, 2)
    expect(parsed.error).toBeNull()
    expect(parsed.rule).toBe(rule)
    expect(parsed.options).toEqual({})
    expect(parsed.entries).toBe(5)
    expect(parsed.covered).toBe(5)
  })

  it('round-trips a 3-state neighborhood-3 rule', () => {
    const rule = '210102' + '0'.repeat(21)
    const built = buildRuleJson(rule, 3)
    expect(built.total).toBe(4)
    expect(parseRuleJson(built.text, 3).rule).toBe(rule)
  })

  it('round-trips a 2-state neighborhood-5 rule', () => {
    const rule = '101' + '0'.repeat(29)
    const built = buildRuleJson(rule, 2, 5)
    expect(built.total).toBe(2)
    expect(parseRuleJson(built.text, 2, 5).rule).toBe(rule)
  })

  it('round-trips a 3-state neighborhood-5 rule', () => {
    const rule = '2101' + '0'.repeat(239)
    const built = buildRuleJson(rule, 3, 5)
    expect(built.total).toBe(3)
    expect(parseRuleJson(built.text, 3, 5).rule).toBe(rule)
  })

  it('round-trips a 2-state depth-2 rule across "/"-separated rows', () => {
    const rule = '1011' + '0'.repeat(60)
    const built = buildRuleJson(rule, 2, 3, 2)
    expect(built.text).toContain('"000/010": 1')
    const parsed = parseRuleJson(built.text, 2, 3, 2)
    expect(parsed.error).toBeNull()
    expect(parsed.rule).toBe(rule)
  })

  it('round-trips a 3-state depth-2 rule', () => {
    const rule = '12021' + '0'.repeat(724)
    const built = buildRuleJson(rule, 3, 3, 2)
    expect(built.text).toContain('"000/001": 2')
    expect(parseRuleJson(built.text, 3, 3, 2).rule).toBe(rule)
  })
})

describe('buildRuleJson output', () => {
  it('writes only the non-zero patterns, indented', () => {
    const built = buildRuleJson('110', 2)
    expect(built.text).toBe(['{', '  "000": 1,', '  "001": 1', '}'].join('\n'))
    expect(built).toEqual({ text: built.text, total: 2, truncated: false, supported: true })
  })

  it('writes one explicit zero for the all-zero rule, so it parses back', () => {
    const built = buildRuleJson('00000000', 2)
    expect(built.total).toBe(0)
    expect(built.truncated).toBe(false)
    expect(built.text).toBe('{\n  "000": 0\n}')
    expect(parseRuleJson(built.text, 2)).toMatchObject({ rule: '00000000', error: null })
  })

  it('writes stochastic options as list values and parses them back', () => {
    const built = buildRuleJson('10000000', 2, 3, 1, { '6': '01' })
    expect(built.text).toContain('"000": 1')
    expect(built.text).toContain('"110": [0, 1]')
    const parsed = parseRuleJson(built.text, 2)
    expect(parsed.rule).toBe('10000000')
    expect(parsed.options).toEqual({ '6': '01' })
  })

  it('lists a pattern that is random even when its digit is 0', () => {
    const built = buildRuleJson('00000000', 2, 3, 1, { '3': '10', '5': '01' })
    expect(built.total).toBe(2)
    expect(built.text).toBe(['{', '  "011": [1, 0],', '  "101": [0, 1]', '}'].join('\n'))
    const parsed = parseRuleJson(built.text, 2)
    expect(parsed.rule).toBe('00010000')
    expect(parsed.options).toEqual({ '3': '10', '5': '01' })
  })
})

describe(`parseRuleJson wildcards ("${RULE_JSON_ANY}")`, () => {
  it('treats the wildcard as any state', () => {
    const parsed = parseRuleJson(`{"${RULE_JSON_ANY}11": 1}`, 2)
    expect(parsed.error).toBeNull()
    expect(parsed.entries).toBe(1)
    expect(parsed.covered).toBe(2)
    expect(parsed.rule).toBe('00010001')
  })

  it('expands several wildcards', () => {
    const parsed = parseRuleJson('{"#2#": 2}', 3)
    expect(parsed.entries).toBe(1)
    expect(parsed.covered).toBe(9)
    expect(parsed.rule).toBe(['000000', '222', '000000', '222', '000000', '222'].join(''))
  })


  it('lets a later wildcard win over an earlier plain pattern', () => {
    const parsed = parseRuleJson('{"###": 0, "110": 1}', 2)
    expect(parsed.entries).toBe(2)
    expect(parsed.covered).toBe(9)
    expect(parsed.rule).toBe('00000010')
  })
})

describe(`"${RULE_JSON_ROW_SEPARATOR}" row separator`, () => {
  it('is ignored when parsing, so multi-row keys work', () => {
    const parsed = parseRuleJson('{"010/110": 1}', 2, 3, 2)
    expect(parsed.error).toBeNull()
    expect(parsed.entries).toBe(1)
    expect(parsed.covered).toBe(1)
    expect(parsed.rule).toBe('0'.repeat(22) + '1' + '0'.repeat(41))
  })

  it('is accepted even for a single-row rule', () => {
    expect(parseRuleJson('{"1/10": 1}', 2).rule).toBe('00000010')
  })
})

describe('parseRuleJson list values', () => {
  it('keeps the first option in the rule and records the picks', () => {
    const parsed = parseRuleJson('{"110": [1, 0]}', 2)
    expect(parsed.rule).toBe('00000010')
    expect(parsed.options).toEqual({ '6': '10' })
    expect(stochasticTable(parsed.options)).toEqual(new Map([[6, '10']]))
  })

  it('drops a one-element list from the options', () => {
    const parsed = parseRuleJson('{"110": [1]}', 2)
    expect(parsed.rule).toBe('00000010')
    expect(parsed.options).toEqual({})
  })
})

describe('buildRuleJson truncation', () => {
  it('stops at a custom entry limit and reports the rest', () => {
    const built = buildRuleJson('1'.repeat(32), 2, 5, 1, null, 10)
    expect(built.supported).toBe(true)
    expect(built.total).toBe(32)
    expect(built.truncated).toBe(true)
    expect(parseRuleJson(built.text, 2, 5).entries).toBe(10)
  })

  it(`truncates at RULE_JSON_MAX_ENTRIES when exceeded`, () => {
    expect(RULE_JSON_MAX_ENTRIES).toBe(1024)
    const digits = getConfig(2, 7, 2).localDigits // 2^14 = 16384 patterns
    const built = buildRuleJson('1'.repeat(digits), 2, 7, 2)
    expect(built.supported).toBe(true)
    expect(built.total).toBe(digits)
    expect(built.truncated).toBe(true)
    expect((built.text.match(/": 1/g) ?? []).length).toBe(RULE_JSON_MAX_ENTRIES)
    const parsed = parseRuleJson(built.text, 2, 7, 2)
    expect(parsed.entries).toBe(RULE_JSON_MAX_ENTRIES)
    expect(parsed.covered).toBe(RULE_JSON_MAX_ENTRIES)
  })
})

describe('parseRuleJsonPatch', () => {

  it('expands wildcards into every covered template', () => {
    const patch = parseRuleJsonPatch('{"1##": 1}', 2)
    expect(patch.entries).toBe(1)
    expect(patch.covered).toBe(4)
    expect(Object.keys(patch.assignments ?? {}).sort()).toEqual(['4', '5', '6', '7'])
    expect(patch.assignments).toEqual({ '4': '1', '5': '1', '6': '1', '7': '1' })
  })


  it('fails like parseRuleJson on bad input', () => {
    const patch = parseRuleJsonPatch('{"11": 0}', 2)
    expect(patch.assignments).toBeNull()
    expect(patch.error).toContain('expected 3')
  })
})

describe('parseRuleJson errors', () => {
  it('rejects text without any pattern', () => {
    for (const text of ['not json', '{}', '', '{ "nope" }']) {
      const parsed = parseRuleJson(text, 2)
      expect(parsed.rule).toBeNull()
      expect(parsed.entries).toBe(0)
      expect(parsed.error).toContain('No patterns found')
    }
  })

  it('rejects a pattern of the wrong length', () => {
    const parsed = parseRuleJson('{"11": 1}', 2)
    expect(parsed.rule).toBeNull()
    expect(parsed.error).toContain('has 2 cells, expected 3')
  })

  it('rejects a pattern character that is not a state', () => {
    const parsed = parseRuleJson('{"1a0": 1}', 2)
    expect(parsed.rule).toBeNull()
    expect(parsed.error).toContain('contains "a"')
  })

  it('rejects values outside the state range', () => {
    expect(parseRuleJson('{"110": 5}', 2).error).toContain('is not a state')
    expect(parseRuleJson('{"110": 12}', 2).error).toContain('is not a state')
    expect(parseRuleJson('{"110": [1, 5]}', 2).error).toContain('is not a state')
  })

  it('rejects an empty list value', () => {
    expect(parseRuleJson('{"110": []}', 2).error).toContain('lists no states')
  })

  it('counts the entries parsed before the failure', () => {
    const parsed = parseRuleJson('{"110": 1, "11": 0}', 2)
    expect(parsed.rule).toBeNull()
    expect(parsed.entries).toBe(1)
  })
})

describe('rule tables too large to materialize', () => {
  // 2 states, neighborhood 7, depth 3 -> 2^21 = 2097152 local digits.
  it('makes buildRuleJson report an unsupported table', () => {
    expect(buildRuleJson('1', 2, 7, 3)).toEqual({ text: '', total: 0, truncated: false, supported: false })
  })

  it('makes parseRuleJson fail with a clear message', () => {
    const parsed = parseRuleJson('{"110": 1}', 2, 7, 3)
    expect(parsed.rule).toBeNull()
    expect(parsed.options).toEqual({})
    expect(parsed.error).toContain('too large')
  })

  it('makes parseRuleJsonPatch fail the same way', () => {
    const patch = parseRuleJsonPatch('{"110": 1}', 2, 7, 3)
    expect(patch.assignments).toBeNull()
    expect(patch.error).toContain('too large')
  })
})

describe('stochasticTable', () => {
  it('returns null when there is nothing random', () => {
    expect(stochasticTable(null)).toBeNull()
    expect(stochasticTable(undefined)).toBeNull()
    expect(stochasticTable({})).toBeNull()
    expect(stochasticTable({ '2': '1' })).toBeNull()
  })

  it('keeps entries with two or more picks', () => {
    expect(stochasticTable({ '2': '01' })).toEqual(new Map([[2, '01']]))
    expect(stochasticTable({ '2': '01', '7': '120', '9': '3' })).toEqual(
      new Map([
        [2, '01'],
        [7, '120'],
      ])
    )
  })

  it('drops keys that are not template indices', () => {
    expect(stochasticTable({ abc: '01', '2': '01' })).toEqual(new Map([[2, '01']]))
  })
})

describe('tolerant text handling', () => {
  it('parses pairs without braces or commas', () => {
    const parsed = parseRuleJson('"110": 1 "001": 1', 2)
    expect(parsed.error).toBeNull()
    expect(parsed.entries).toBe(2)
    expect(parsed.rule).toBe('01000010')
  })

  it('ignores line and block comments', () => {
    const parsed = parseRuleJson('{ // lead\n "110": 1, /* mid */ "011": 0\n}', 2)
    expect(parsed.entries).toBe(2)
    expect(parsed.rule).toBe('00000010')
  })
})
