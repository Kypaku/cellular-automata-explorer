import { describe, expect, it } from 'vitest'
import { resolveTargetTag } from '../src/utils/targetTag'
import {
  AGENT_EVOLUTION_TAG, AGENT_TAG, AGENT_TREE_TAG, ALL_STATES_TAG, CHAOS_TAG,
  CHAOS2_TAG, CUSTOM_SEARCH_TAG, FIELDS_TAG, GLIDERS_TAG, LARGE_STRUCTURES_TAG, LINES_TAG,
} from '../src/constants/ca'

describe('resolveTargetTag', () => {
  it.each([
    AGENT_EVOLUTION_TAG, AGENT_TAG, AGENT_TREE_TAG, ALL_STATES_TAG, CHAOS_TAG,
    CHAOS2_TAG, CUSTOM_SEARCH_TAG, FIELDS_TAG, GLIDERS_TAG, LARGE_STRUCTURES_TAG, LINES_TAG,
  ])('uses %s for a missing or blank target', (fallback) => {
    for (const target of ['', ' \t\n ', undefined, null]) {
      expect(resolveTargetTag(target, fallback)).toBe(fallback)
    }
    expect(resolveTargetTag('  custom tag  ', fallback)).toBe('custom tag')
  })
})
