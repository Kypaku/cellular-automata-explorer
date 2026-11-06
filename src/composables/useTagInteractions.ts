import { computed, ref, type Ref } from 'vue'
import type { CollisionMode, CustomPattern, RuleMode, RuleParts, RuleSnapshot } from '../types/ca'
import { CUSTOM_SEARCH_STORAGE_KEY } from '../constants/ca'
import { partsFromSnapshot } from '../utils/caMath'
import { testRuleAgainstAllTags, type TagTestResult } from '../utils/caAnalysis'
import type { useRuleTags } from './useRuleTags'
import { signatureOf } from './useRuleTags.helpers'

export interface TagInteractionsDeps {
  mode: Ref<RuleMode>
  stateCount: Ref<number>
  neighborhood: Ref<number>
  depth: Ref<number>
  codeValue: Ref<number>
  /** Totalistic digit table when codes exceed 2^53 (it then replaces `codeValue`), else undefined. */
  totalisticRule?: () => string | undefined
  ruleInputValue: Ref<string>
  emissionInputValue: Ref<string>
  collisionMode: Ref<CollisionMode>
  collisionFixed: Ref<number>
  captureRuleSnapshot: () => RuleSnapshot
  applyRuleSnapshot: (snapshot: RuleSnapshot | null | undefined) => void
  tags: ReturnType<typeof useRuleTags>
}

/** Reads the persisted custom-search templates (kept in sync by CustomSearchPanel). */
function loadCustomSearchPatterns(): CustomPattern[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SEARCH_STORAGE_KEY)
    if (!raw) {
      return []
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as CustomPattern[]) : []
  } catch {
    return []
  }
}

/**
 * Wires up the "current rule's tags" UI (toggle a tag on the current rule,
 * browse/navigate saved rules for a tag) and the "test current rule against
 * every analysis" feature (TagsPanel's test-rule button).
 */
export function useTagInteractions(deps: TagInteractionsDeps) {
  const { mode, stateCount, codeValue, ruleInputValue, captureRuleSnapshot, applyRuleSnapshot, tags } = deps

  /** Fields that identify "the same rule" for tagging, independent of init/seed/height. */
  function currentRuleParts(): RuleParts {
    const totalisticRule = mode.value === 'totalistic' ? deps.totalisticRule?.() : undefined
    // Snapshot capture is read-only; local identity also needs its random options.
    return partsFromSnapshot({
      stateCount: stateCount.value,
      mode: mode.value,
      code: totalisticRule ? 0 : codeValue.value,
      totalisticRule,
      localRule: ruleInputValue.value,
      stochastic: mode.value === 'local' ? captureRuleSnapshot().stochastic : undefined,
      neighborhood: deps.neighborhood.value,
      depth: deps.depth.value,
      emissionRule: deps.emissionInputValue.value,
      collisionMode: deps.collisionMode.value,
      collisionFixed: deps.collisionFixed.value,
    })
  }

  const currentRuleTags = computed(() => tags.tagsForRule(currentRuleParts()))

  function loadActiveTaggedRule(): void {
    if (tags.activeRule.value) {
      applyRuleSnapshot(tags.activeRule.value.snapshot)
    }
  }

  function onToggleTag(tagName: string): void {
    tags.toggleTagOnRule(tagName, currentRuleParts(), captureRuleSnapshot())
  }

  // Result of "test current rule for tags": which tag every analysis would assign.
  const tagTestResults = ref<TagTestResult[] | null>(null)
  let testedSignature: string | null = null

  // Runs every analysis on the current rule and records which tags it would get.
  function onTestRuleTags(): void {
    const parts = partsFromSnapshot(captureRuleSnapshot())
    testedSignature = signatureOf(parts)
    tagTestResults.value = testRuleAgainstAllTags(parts, loadCustomSearchPatterns())
  }

  // Attaches a passed test's tag to the current rule (class tags replace the rule's
  // existing class; orthogonal tags are added independently), creating it if needed.
  function onApplyTestTag(result: TagTestResult): void {
    const snapshot = captureRuleSnapshot()
    const parts = partsFromSnapshot(snapshot)
    if (testedSignature !== signatureOf(parts) || !tagTestResults.value?.includes(result)) {
      tagTestResults.value = null
      return
    }
    if (result.kind === 'class') {
      tags.applyAnalysisTag(result.tag, parts, snapshot)
    } else {
      tags.applyOrthogonalTag(result.tag, true, parts, snapshot)
    }
  }

  function onBrowseTag(tagName: string): void {
    tags.selectTag(tagName)
  }

  function onNextTaggedRule(): void {
    tags.next()
    loadActiveTaggedRule()
  }

  function onPrevTaggedRule(): void {
    tags.prev()
    loadActiveTaggedRule()
  }

  function onJumpToTaggedRule(index: number): void {
    tags.jumpTo(index)
    loadActiveTaggedRule()
  }

  async function onImportFile(file: File): Promise<void> {
    const accepted = await tags.importFromFile(file)
    if (!accepted && tags.importError?.value && typeof window !== 'undefined') {
      window.alert(tags.importError.value)
    }
  }

  return {
    currentRuleTags,
    onToggleTag,
    tagTestResults,
    onTestRuleTags,
    onApplyTestTag,
    onBrowseTag,
    onNextTaggedRule,
    onPrevTaggedRule,
    onJumpToTaggedRule,
    onImportFile,
  }
}
