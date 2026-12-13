import { ref, type Ref } from 'vue'
import type {
  AnalysisInitMode,
  AnalysisRuleInput,
  AnalysisSourceMode,
  CollisionMode,
  CustomPattern,
  GliderCondition,
  RuleMode,
  RuleParts,
  RuleSnapshot,
  SubAnalyzeOptions,
} from '../types/ca'
import { AGENT_EVOLUTION_TAG, AGENT_TAG, AGENT_TREE_TAG, ALL_STATES_TAG, CHAOS_TAG, CHAOS2_TAG, CUSTOM_SEARCH_TAG, FIELDS_TAG, GLIDERS_TAG, LARGE_STRUCTURES_TAG, LINES_TAG } from '../constants/ca'
import { resolveTargetTag } from '../utils/targetTag'
import { partsFromSnapshot } from '../utils/caMath'
import { snapshotToGenome } from '../utils/analysis/evolution'
import type { useRuleTags } from './useRuleTags'
import type { useRuleAnalysis } from './useRuleAnalysis'
import type { useRuleFieldsAnalysis } from './useRuleFieldsAnalysis'
import type { useRuleGlidersAnalysis } from './useRuleGlidersAnalysis'
import type { useRuleCustomSearchAnalysis } from './useRuleCustomSearchAnalysis'
import type { useRuleLinesAnalysis } from './useRuleLinesAnalysis'
import type { useRuleChaosAnalysis } from './useRuleChaosAnalysis'
import type { useRuleChaos2Analysis } from './useRuleChaos2Analysis'
import type { useRuleAllStatesAnalysis } from './useRuleAllStatesAnalysis'
import type { useRuleAgentAnalysis } from './useRuleAgentAnalysis'
import type { useAgentEvolution } from './useAgentEvolution'
import type { useAgentTreeSearch } from './useAgentTreeSearch'
import type { useRuleSubAnalysis } from './useRuleSubAnalysis'

export interface AnalysisRunnersDeps {
  stateCount: Ref<number>
  mode: Ref<RuleMode>
  neighborhood: Ref<number>
  depth: Ref<number>
  collisionMode: Ref<CollisionMode>
  collisionFixed: Ref<number>
  applyRuleSnapshot: (snapshot: RuleSnapshot) => void
  captureRuleSnapshot: () => RuleSnapshot
  tags: ReturnType<typeof useRuleTags>
  analysis: ReturnType<typeof useRuleAnalysis>
  fields: ReturnType<typeof useRuleFieldsAnalysis>
  gliders: ReturnType<typeof useRuleGlidersAnalysis>
  customSearch: ReturnType<typeof useRuleCustomSearchAnalysis>
  lines: ReturnType<typeof useRuleLinesAnalysis>
  chaos: ReturnType<typeof useRuleChaosAnalysis>
  chaos2: ReturnType<typeof useRuleChaos2Analysis>
  allStates: ReturnType<typeof useRuleAllStatesAnalysis>
  agent: ReturnType<typeof useRuleAgentAnalysis>
  agentEvolution: ReturnType<typeof useAgentEvolution>
  agentTree: ReturnType<typeof useAgentTreeSearch>
  sub: ReturnType<typeof useRuleSubAnalysis>
}

interface FoundRule {
  parts: RuleParts
  snapshot: RuleSnapshot
  tag: string
}

/**
 * Shared bookkeeping for an orthogonal analysis run: tracks which rules the
 * CURRENT (or most recently finished) run tagged so "undo found" can untag
 * exactly them, and "clear tag" can wipe a tag off every rule regardless of
 * which run tagged them.
 */
function useFoundRulesTracker(applyOrthogonalTag: ReturnType<typeof useRuleTags>['applyOrthogonalTag'], clearTag: ReturnType<typeof useRuleTags>['clearTag'], fallbackTag: string) {
  const foundRules = ref<FoundRule[]>([])

  function reset(): void {
    foundRules.value = []
  }

  function apply(tag: string) {
    return (found: boolean, parts: RuleParts, snapshot: RuleSnapshot): void => {
      if (found) {
        foundRules.value.push({ parts, snapshot, tag })
      }
      applyOrthogonalTag(tag, found, parts, snapshot)
    }
  }

  function undo(): void {
    for (const { parts, snapshot, tag } of foundRules.value) {
      applyOrthogonalTag(tag, false, parts, snapshot)
    }
    foundRules.value = []
  }

  function clear(tagName: string): void {
    clearTag(String(tagName || '').trim() || fallbackTag)
    foundRules.value = []
  }

  return { foundRules, reset, apply, undo, clear }
}

interface RunAnalysisPayload {
  from: number
  to: number
  width: number
  height: number
  init: AnalysisInitMode
  chaosFlux: number
  sparseFill: number
  windowFraction: number
  starts: number
  sourceMode: AnalysisSourceMode
  sampleCount: number
  tags: string[]
}

interface RunFieldsAnalysisPayload {
  from: number
  to: number
  width: number
  height: number
  init: AnalysisInitMode
  blockWidth: number
  blockHeight: number
  minPercent: number
  sourceMode: AnalysisSourceMode
  sampleCount: number
  tags: string[]
  targetTag: string
}

interface RunGlidersAnalysisPayload {
  from: number
  to: number
  width: number
  height: number
  init: AnalysisInitMode
  blockWidth: number
  blockHeight: number
  maxPeriods: number
  minShift: number
  minMatches: number
  backgroundMin: number
  spaceshipRepeats: number
  spaceshipGap: number
  spaceshipStep: number
  spaceshipDetections: number
  condition: GliderCondition
  sourceMode: AnalysisSourceMode
  sampleCount: number
  tags: string[]
  targetTag: string
}

interface RunCustomSearchPayload {
  from: number
  to: number
  width: number
  height: number
  init: AnalysisInitMode
  negativePatterns: CustomPattern[]
  sourceMode: AnalysisSourceMode
  sampleCount: number
  tags: string[]
  targetTag: string
}

interface RunLinesAnalysisPayload {
  from: number
  to: number
  width: number
  height: number
  init: AnalysisInitMode
  cutTop: number
  minBlock: number
  maxBlock: number
  blockStep: number
  lineCount: number
  ignoreBackground: boolean
  maxPeriod: number
  maxDrift: number
  sourceMode: AnalysisSourceMode
  sampleCount: number
  tags: string[]
  targetTag: string
}

interface RunChaosAnalysisPayload {
  from: number
  to: number
  width: number
  height: number
  init: AnalysisInitMode
  cutTop: number
  blockSize: number
  maxDominant: number
  sourceMode: AnalysisSourceMode
  sampleCount: number
  tags: string[]
  targetTag: string
}

interface RunChaos2AnalysisPayload {
  from: number
  to: number
  width: number
  height: number
  init: AnalysisInitMode
  cutTop: number
  blockSize: number
  maxUnique: number
  ignoreStatic: boolean
  sourceMode: AnalysisSourceMode
  sampleCount: number
  tags: string[]
  targetTag: string
}

interface RunAllStatesAnalysisPayload {
  from: number
  to: number
  width: number
  height: number
  init: AnalysisInitMode
  bottomPercent: number
  sourceMode: AnalysisSourceMode
  sampleCount: number
  tags: string[]
  targetTag: string
}

interface RunAgentAnalysisPayload {
  from: number
  to: number
  width: number
  height: number
  init: AnalysisInitMode
  memorySize: number
  sequenceLength: number
  health: number
  stagnantRepeats: number
  collectDetails: boolean
  sourceMode: AnalysisSourceMode
  sampleCount: number
  tags: string[]
  targetTag: string
}

interface RunAgentEvolutionPayload {
  width: number
  height: number
  maxHeight: number
  heightGrowth: number
  survivorPercent: number
  init: AnalysisInitMode
  memorySize: number
  sequenceLength: number
  health: number
  stagnantRepeats: number
  populationSize: number
  generations: number
  eliteCount: number
  mutationRate: number
  crossoverRate: number
  tournamentSize: number
  frozenPenalty: number
  seedCurrent: boolean
}

interface RunAgentTreePayload {
  width: number
  height: number
  maxHeight: number
  heightGrowth: number
  survivorPercent: number
  init: AnalysisInitMode
  memorySize: number
  sequenceLength: number
  health: number
  stagnantRepeats: number
  branching: number
  mutationRate: number
  frozenPenalty: number
  maxDepth: number
  maxRules: number
  restart: boolean
  maxRoots: number
  seedCurrent: boolean
}

interface TagBestPayload {
  targetTag: string
  count: number
}
interface RunSubAnalysisPayload {
  sourceMode: AnalysisSourceMode
  from: number
  to: number
  sampleCount: number
  tags: string[]
  init: AnalysisInitMode
  height: number
  targetTag: string
  options: SubAnalyzeOptions
}

/**
 * Wires every "run analysis" panel to its composable's `start()`, resolving
 * the "tags" source mode into concrete rules, tracking which rules the found
 * (orthogonal) analyses tag so they can be undone/cleared, and dispatching
 * "select rule" from the sub-analysis results list back into the rule editor.
 */
export function useAnalysisRunners(deps: AnalysisRunnersDeps) {
  const { stateCount, mode, neighborhood, depth, collisionMode, collisionFixed, applyRuleSnapshot, captureRuleSnapshot, tags, analysis, fields, gliders, customSearch, lines, chaos, chaos2, allStates, agent, agentEvolution, agentTree, sub } = deps

  /** Resolves the union of saved rules carrying any of the given tags into
   * classifier-ready inputs (parts + snapshot + display name). */
  function rulesForTags(tagNames: string[]): AnalysisRuleInput[] {
    const selected = new Set(tagNames)
    if (!selected.size) {
      return []
    }
    return tags.rules
      .filter((rule) => Array.isArray(rule.tags) && rule.tags.some((t) => selected.has(t)))
      .map((rule) => ({
        parts: partsFromSnapshot(rule.snapshot),
        snapshot: rule.snapshot,
        name: rule.name,
      }))
  }

  function onRunAnalysis({
    from,
    to,
    width,
    height,
    init: analysisInit,
    chaosFlux,
    sparseFill,
    windowFraction,
    starts,
    sourceMode,
    sampleCount,
    tags: selectedTags,
  }: RunAnalysisPayload): void {
    analysis.start({
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
      from,
      to,
      width,
      height,
      init: analysisInit,
      chaosFlux,
      sparseFill,
      windowFraction,
      starts,
      sourceMode,
      sampleCount,
      rules: sourceMode === 'tags' ? rulesForTags(selectedTags) : undefined,
      apply: tags.applyAnalysisTag,
    })
  }

  const fieldsTracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, FIELDS_TAG)

  function onRunFieldsAnalysis({
    from,
    to,
    width,
    height,
    init: fieldsInit,
    blockWidth,
    blockHeight,
    minPercent,
    sourceMode,
    sampleCount,
    tags: selectedTags,
    targetTag,
  }: RunFieldsAnalysisPayload): void {
    const tag = resolveTargetTag(targetTag, FIELDS_TAG)
    if (fields.running.value) return
    fieldsTracker.reset()
    fields.start({
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
      from,
      to,
      width,
      height,
      init: fieldsInit,
      blockWidth,
      blockHeight,
      minPercent,
      sourceMode,
      sampleCount,
      rules: sourceMode === 'tags' ? rulesForTags(selectedTags) : undefined,
      apply: fieldsTracker.apply(tag),
    })
  }

  const glidersTracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, GLIDERS_TAG)

  function onRunGlidersAnalysis({
    from,
    to,
    width,
    height,
    init: glidersInit,
    blockWidth,
    blockHeight,
    maxPeriods,
    minShift,
    minMatches,
    backgroundMin,
    spaceshipRepeats,
    spaceshipGap,
    spaceshipStep,
    spaceshipDetections,
    condition,
    sourceMode,
    sampleCount,
    tags: selectedTags,
    targetTag,
  }: RunGlidersAnalysisPayload): void {
    const tag = resolveTargetTag(targetTag, GLIDERS_TAG)
    if (gliders.running.value) return
    glidersTracker.reset()
    gliders.start({
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
      from,
      to,
      width,
      height,
      init: glidersInit,
      blockWidth,
      blockHeight,
      maxPeriods,
      minShift,
      minMatches,
      backgroundMin,
      spaceshipRepeats,
      spaceshipGap,
      spaceshipStep,
      spaceshipDetections,
      condition,
      sourceMode,
      sampleCount,
      rules: sourceMode === 'tags' ? rulesForTags(selectedTags) : undefined,
      apply: glidersTracker.apply(tag),
    })
  }

  const customSearchTracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, CUSTOM_SEARCH_TAG)

  function onRunCustomSearch({
    from,
    to,
    width,
    height,
    init: customInit,
    negativePatterns,
    sourceMode,
    sampleCount,
    tags: selectedTags,
    targetTag,
  }: RunCustomSearchPayload): void {
    const tag = resolveTargetTag(targetTag, CUSTOM_SEARCH_TAG)
    if (customSearch.running.value) return
    customSearchTracker.reset()
    customSearch.start({
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
      from,
      to,
      width,
      height,
      init: customInit,
      negativePatterns,
      sourceMode,
      sampleCount,
      rules: sourceMode === 'tags' ? rulesForTags(selectedTags) : undefined,
      apply: customSearchTracker.apply(tag),
    })
  }

  const linesTracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, LINES_TAG)

  function onRunLinesAnalysis({
    from,
    to,
    width,
    height,
    init: linesInit,
    cutTop,
    minBlock,
    maxBlock,
    blockStep,
    lineCount,
    ignoreBackground,
    maxPeriod,
    maxDrift,
    sourceMode,
    sampleCount,
    tags: selectedTags,
    targetTag,
  }: RunLinesAnalysisPayload): void {
    const tag = resolveTargetTag(targetTag, LINES_TAG)
    if (lines.running.value) return
    linesTracker.reset()
    lines.start({
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
      from,
      to,
      width,
      height,
      init: linesInit,
      cutTop,
      minBlock,
      maxBlock,
      blockStep,
      lineCount,
      ignoreBackground,
      maxPeriod,
      maxDrift,
      sourceMode,
      sampleCount,
      rules: sourceMode === 'tags' ? rulesForTags(selectedTags) : undefined,
      apply: linesTracker.apply(tag),
    })
  }

  const chaosTracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, CHAOS_TAG)

  function onRunChaosAnalysis({
    from,
    to,
    width,
    height,
    init: chaosInit,
    cutTop,
    blockSize,
    maxDominant,
    sourceMode,
    sampleCount,
    tags: selectedTags,
    targetTag,
  }: RunChaosAnalysisPayload): void {
    const tag = resolveTargetTag(targetTag, CHAOS_TAG)
    if (chaos.running.value) return
    chaosTracker.reset()
    chaos.start({
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
      from,
      to,
      width,
      height,
      init: chaosInit,
      cutTop,
      blockSize,
      maxDominant,
      sourceMode,
      sampleCount,
      rules: sourceMode === 'tags' ? rulesForTags(selectedTags) : undefined,
      apply: chaosTracker.apply(tag),
    })
  }

  const chaos2Tracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, CHAOS2_TAG)

  function onRunChaos2Analysis({
    from,
    to,
    width,
    height,
    init: chaos2Init,
    cutTop,
    blockSize,
    maxUnique,
    ignoreStatic,
    sourceMode,
    sampleCount,
    tags: selectedTags,
    targetTag,
  }: RunChaos2AnalysisPayload): void {
    const tag = resolveTargetTag(targetTag, CHAOS2_TAG)
    if (chaos2.running.value) return
    chaos2Tracker.reset()
    chaos2.start({
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
      from,
      to,
      width,
      height,
      init: chaos2Init,
      cutTop,
      blockSize,
      maxUnique,
      ignoreStatic,
      sourceMode,
      sampleCount,
      rules: sourceMode === 'tags' ? rulesForTags(selectedTags) : undefined,
      apply: chaos2Tracker.apply(tag),
    })
  }

  const allStatesTracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, ALL_STATES_TAG)

  function onRunAllStatesAnalysis({
    from,
    to,
    width,
    height,
    init: allStatesInit,
    bottomPercent,
    sourceMode,
    sampleCount,
    tags: selectedTags,
    targetTag,
  }: RunAllStatesAnalysisPayload): void {
    const tag = resolveTargetTag(targetTag, ALL_STATES_TAG)
    if (allStates.running.value) return
    allStatesTracker.reset()
    allStates.start({
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
      from,
      to,
      width,
      height,
      init: allStatesInit,
      bottomPercent,
      sourceMode,
      sampleCount,
      rules: sourceMode === 'tags' ? rulesForTags(selectedTags) : undefined,
      apply: allStatesTracker.apply(tag),
    })
  }

  const agentTracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, AGENT_TAG)

  function onRunAgentAnalysis({
    from,
    to,
    width,
    height,
    init: agentInit,
    memorySize,
    sequenceLength,
    health,
    stagnantRepeats,
    collectDetails,
    sourceMode,
    sampleCount,
    tags: selectedTags,
    targetTag,
  }: RunAgentAnalysisPayload): void {
    const tag = resolveTargetTag(targetTag, AGENT_TAG)
    if (agent.running.value) return
    agentTracker.reset()
    agent.start({
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
      from,
      to,
      width,
      height,
      init: agentInit,
      memorySize,
      sequenceLength,
      health,
      stagnantRepeats,
      collectDetails,
      sourceMode,
      sampleCount,
      rules: sourceMode === 'tags' ? rulesForTags(selectedTags) : undefined,
      apply: agentTracker.apply(tag),
    })
  }

  const evolutionTracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, AGENT_EVOLUTION_TAG)

  /**
   * Evolutionary rule search: the rule is a genome, every rule condition is a
   * gene, and the agent-survival test scores each candidate (see
   * `useAgentEvolution`). Nothing is tagged automatically — the user picks how
   * many of the best rules to tag once a run looks promising.
   */
  function onRunAgentEvolution(payload: RunAgentEvolutionPayload): void {
    const genomeContext = {
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
    }
    agentEvolution.start({
      ...genomeContext,
      width: payload.width,
      init: payload.init,
      height: payload.height,
      maxHeight: payload.maxHeight,
      heightGrowth: payload.heightGrowth,
      survivorPercent: payload.survivorPercent,
      memorySize: payload.memorySize,
      sequenceLength: payload.sequenceLength,
      health: payload.health,
      stagnantRepeats: payload.stagnantRepeats,
      populationSize: payload.populationSize,
      generations: payload.generations,
      eliteCount: payload.eliteCount,
      mutationRate: payload.mutationRate,
      crossoverRate: payload.crossoverRate,
      tournamentSize: payload.tournamentSize,
      frozenPenalty: payload.frozenPenalty,
      seedGenome: payload.seedCurrent ? snapshotToGenome(captureRuleSnapshot(), genomeContext) : undefined,
    })
  }

  /** Tags the best `count` rules of the current population with the chosen tag. */
  function onTagEvolutionBest({ targetTag, count }: TagBestPayload): void {
    const tag = resolveTargetTag(targetTag, AGENT_EVOLUTION_TAG)
    evolutionTracker.reset()
    const apply = evolutionTracker.apply(tag)
    for (const row of agentEvolution.rows.slice(0, Math.max(1, Math.floor(count)))) {
      apply(true, row.parts, row.snapshot)
    }
  }

  const treeTracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, AGENT_TREE_TAG)

  /**
   * Tree search: the same agent-survival score as the evolutionary hunt, but the
   * rule space is walked as a tree of single mutations (see `useAgentTreeSearch`).
   * Nothing is tagged automatically — the user picks how many of the best rules
   * to tag once a run looks promising.
   */
  function onRunAgentTree(payload: RunAgentTreePayload): void {
    const genomeContext = {
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
    }
    agentTree.start({
      ...genomeContext,
      width: payload.width,
      init: payload.init,
      height: payload.height,
      maxHeight: payload.maxHeight,
      heightGrowth: payload.heightGrowth,
      survivorPercent: payload.survivorPercent,
      memorySize: payload.memorySize,
      sequenceLength: payload.sequenceLength,
      health: payload.health,
      stagnantRepeats: payload.stagnantRepeats,
      branching: payload.branching,
      mutationRate: payload.mutationRate,
      frozenPenalty: payload.frozenPenalty,
      maxDepth: payload.maxDepth,
      maxRules: payload.maxRules,
      restart: payload.restart,
      maxRoots: payload.maxRoots,
      seedGenome: payload.seedCurrent ? snapshotToGenome(captureRuleSnapshot(), genomeContext) : undefined,
    })
  }

  /** Tags the best `count` rules the tree search has found with the chosen tag. */
  function onTagTreeBest({ targetTag, count }: TagBestPayload): void {
    const tag = resolveTargetTag(targetTag, AGENT_TREE_TAG)
    treeTracker.reset()
    const apply = treeTracker.apply(tag)
    for (const row of agentTree.rows.slice(0, Math.max(1, Math.floor(count)))) {
      apply(true, row.parts, row.snapshot)
    }
  }

  /** Saves the full traversal log (every rule tested, every step of the walk). */
  function onDownloadTreeLog(): void {
    const blob = new Blob([agentTree.buildLogText()], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `ca-tree-search-log-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  const subTracker = useFoundRulesTracker(tags.applyOrthogonalTag, tags.clearTag, LARGE_STRUCTURES_TAG)
  function onRunSubAnalysis({
    sourceMode,
    from,
    to,
    sampleCount,
    tags: selectedTags,
    init: subInit,
    height,
    targetTag,
    options,
  }: RunSubAnalysisPayload): void {
    const tag = resolveTargetTag(targetTag, LARGE_STRUCTURES_TAG)
    if (sub.running.value) return
    subTracker.reset()
    sub.start({
      stateCount: stateCount.value,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      collisionMode: collisionMode.value,
      collisionFixed: collisionFixed.value,
      sourceMode,
      from,
      to,
      sampleCount,
      init: subInit,
      height,
      rules: sourceMode === 'tags' ? rulesForTags(selectedTags) : undefined,
      options,
      apply: subTracker.apply(tag),
    })
  }

  function onSelectSubRule(snapshot: RuleSnapshot): void {
    applyRuleSnapshot(snapshot)
  }

  return {
    onRunAnalysis,
    onRunFieldsAnalysis,
    onUndoFieldsFound: fieldsTracker.undo,
    onClearFieldsTag: fieldsTracker.clear,
    fieldsFoundRules: fieldsTracker.foundRules,
    onRunGlidersAnalysis,
    onUndoGlidersFound: glidersTracker.undo,
    onClearGlidersTag: glidersTracker.clear,
    glidersFoundRules: glidersTracker.foundRules,
    onRunCustomSearch,
    onUndoCustomSearchFound: customSearchTracker.undo,
    onClearCustomSearchTag: customSearchTracker.clear,
    customSearchFoundRules: customSearchTracker.foundRules,
    onRunLinesAnalysis,
    onUndoLinesFound: linesTracker.undo,
    onClearLinesTag: linesTracker.clear,
    linesFoundRules: linesTracker.foundRules,
    onRunChaosAnalysis,
    onUndoChaosFound: chaosTracker.undo,
    onClearChaosTag: chaosTracker.clear,
    chaosFoundRules: chaosTracker.foundRules,
    onRunChaos2Analysis,
    onUndoChaos2Found: chaos2Tracker.undo,
    onClearChaos2Tag: chaos2Tracker.clear,
    chaos2FoundRules: chaos2Tracker.foundRules,
    onRunAllStatesAnalysis,
    onUndoAllStatesFound: allStatesTracker.undo,
    onClearAllStatesTag: allStatesTracker.clear,
    allStatesFoundRules: allStatesTracker.foundRules,
    onRunAgentAnalysis,
    onUndoAgentFound: agentTracker.undo,
    onClearAgentTag: agentTracker.clear,
    agentFoundRules: agentTracker.foundRules,
    onRunAgentEvolution,
    onTagEvolutionBest,
    onUndoEvolutionFound: evolutionTracker.undo,
    onClearEvolutionTag: evolutionTracker.clear,
    evolutionFoundRules: evolutionTracker.foundRules,
    onRunAgentTree,
    onTagTreeBest,
    onDownloadTreeLog,
    onUndoTreeFound: treeTracker.undo,
    onClearTreeTag: treeTracker.clear,
    treeFoundRules: treeTracker.foundRules,
    onRunSubAnalysis,
    onUndoSubFound: subTracker.undo,
    onClearSubTag: subTracker.clear,
    subFoundRules: subTracker.foundRules,
    onSelectSubRule,
  }
}
