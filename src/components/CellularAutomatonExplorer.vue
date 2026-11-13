<script setup lang="ts">
import { computed, onMounted, ref, unref } from 'vue'
import '../assets/cellular-automaton.css'
import { useCellularAutomaton } from '../composables/useCellularAutomaton'
import { useRuleTags } from '../composables/useRuleTags'
import { useRuleAnalysis } from '../composables/useRuleAnalysis'
import { useRuleFieldsAnalysis } from '../composables/useRuleFieldsAnalysis'
import { useRuleGlidersAnalysis } from '../composables/useRuleGlidersAnalysis'
import { useRuleCustomSearchAnalysis } from '../composables/useRuleCustomSearchAnalysis'
import { useRuleLinesAnalysis } from '../composables/useRuleLinesAnalysis'
import { useRuleChaosAnalysis } from '../composables/useRuleChaosAnalysis'
import { useRuleChaos2Analysis } from '../composables/useRuleChaos2Analysis'
import { useRuleAllStatesAnalysis } from '../composables/useRuleAllStatesAnalysis'
import { useRuleAgentAnalysis } from '../composables/useRuleAgentAnalysis'
import { useAgentEvolution } from '../composables/useAgentEvolution'
import { useAgentTreeSearch } from '../composables/useAgentTreeSearch'
import type { TreeLogEntry } from '../composables/useAgentTreeSearch'
import { useRuleSubAnalysis } from '../composables/useRuleSubAnalysis'
import { useRuleConservation } from '../composables/useRuleConservation'
import { useCa03Rule } from '../composables/useCa03Rule'
import { useTagInteractions } from '../composables/useTagInteractions'
import { useAnalysisRunners } from '../composables/useAnalysisRunners'
import { useCaShareLink } from '../composables/useCaShareLink'
import RuleControls from './ca/RuleControls.vue'
import InitControls from './ca/InitControls.vue'
import LegendPanel from './ca/LegendPanel.vue'
import ViewPanel from './ca/ViewPanel.vue'
import RenderPanel from './ca/RenderPanel.vue'
import TagsPanel from './ca/TagsPanel.vue'
import AnalysisPanel from './ca/AnalysisPanel.vue'
import FieldsAnalysisPanel from './ca/FieldsAnalysisPanel.vue'
import GlidersAnalysisPanel from './ca/GlidersAnalysisPanel.vue'
import CustomSearchPanel from './ca/CustomSearchPanel.vue'
import LinesAnalysisPanel from './ca/LinesAnalysisPanel.vue'
import ChaosAnalysisPanel from './ca/ChaosAnalysisPanel.vue'
import Chaos2AnalysisPanel from './ca/Chaos2AnalysisPanel.vue'
import AllStatesAnalysisPanel from './ca/AllStatesAnalysisPanel.vue'
import AgentAnalysisPanel from './ca/AgentAnalysisPanel.vue'
import AgentEvolutionPanel from './ca/AgentEvolutionPanel.vue'
import AgentTreeSearchPanel from './ca/AgentTreeSearchPanel.vue'
import SubAnalysisPanel from './ca/SubAnalysisPanel.vue'
import ConservationPanel from './ca/ConservationPanel.vue'
import RuleMetricsPanel from './ca/RuleMetricsPanel.vue'
import RulePassportPanel from './ca/RulePassportPanel.vue'
import EnsemblePanel from './ca/EnsemblePanel.vue'
import InverseDynamicsPanel from './ca/InverseDynamicsPanel.vue'
import BasinFieldPanel from './ca/BasinFieldPanel.vue'
import RuleFormulaPanel from './ca/RuleFormulaPanel.vue'
import RuleTablePanel from './ca/RuleTablePanel.vue'
import { useRuleTableEdit } from '../composables/useRuleTableEdit'
import GollyExchangePanel from './ca/GollyExchangePanel.vue'
import FamousRulesPanel from './ca/FamousRulesPanel.vue'
import { famousRuleSnapshot } from '../utils/famousRules'
import { useSeedDraw } from '../composables/useSeedDraw'
import type { FamousRule } from '../types/ca'

const ca = useCellularAutomaton()
const {
  COL,
  canvasRef,
  H,
  W,
  mode,
  stateCount,
  neighborhood,
  depth,
  init,
  noise,
  extraRows,
  codeValue,
  codeText,
  bigCode,
  codeMax,
  showCodeControl,
  canConvertToTemplate,
  sliderLabelText,
  ruleInputValue,
  ruleLabelText,
  ruleStatusText,
  emissionInputValue,
  emissionLabelText,
  emissionStatusText,
  collisionMode,
  collisionFixed,
  energyEnabled,
  initialEnergy,
  seedInputValue,
  seedLabelText,
  seedStatusText,
  seedPlaceholder,
  heightStatusText,
  widthStatusText,
  noiseStatusText,
  legendItems,
  keyText,
  grid,
  run,
  continueSimulation,
  onExtraRowsInput,
  setInit,
  setMode,
  setStateCount,
  setNeighborhood,
  setDepth,
  convertTotalisticToTemplate,
  onCodeSliderInput,
  onCodeNumberInput,
  onCodeNumberChange,
  onHeightSliderInput,
  onHeightNumberInput,
  onWidthSliderInput,
  onWidthNumberInput,
  onNoiseSliderInput,
  onNoiseNumberInput,
  onNoisePreset,
  onRuleInput,
  applyRuleJson,
  stochasticOptions,
  onLegendCellClick,
  onSeedInput,
  applySeed,
  onRandomRule,
  onEmissionInput,
  setCollisionMode,
  onCollisionFixedInput,
  setEnergyEnabled,
  onInitialEnergyInput,
  initialize,
  captureRuleSnapshot,
  applyRuleSnapshot,
  shareState,
  applyShareState,
  currentTotalisticRule,
  getRenderContext,
} = ca

// Link to the current rule in the URL hash (applied on load / hashchange, kept up to date).
const { shareUrl, linkWarning, start: startShareLink } = useCaShareLink({ shareState, applyShareState })
// Drawing the initial row with the pointer on the diagram (off unless switched on in Initial Conditions).
const seedDraw = useSeedDraw({ canvasRef, grid, W, stateCount, palette: COL, seedInputValue, applySeed })
const { drawMode, drawState } = seedDraw

const tagsApi = useRuleTags()
const { tags, rules, activeTag, activeIndex, rulesForActiveTag, navStatusText, tagCounts, addTag, renameTag, deleteTag, closeBrowse, deleteRule, exportToFile } = tagsApi

const analysisApi = useRuleAnalysis()
const { running: analysisRunning, done: analysisDone, total: analysisTotal, progress: analysisProgress, currentCode: analysisCurrentCode, counts: analysisCounts, stop: stopAnalysis } = analysisApi

const fieldsApi = useRuleFieldsAnalysis()
const { running: fieldsRunning, done: fieldsDone, total: fieldsTotal, progress: fieldsProgress, currentCode: fieldsCurrentCode, found: fieldsFound, stop: stopFieldsAnalysis } = fieldsApi

const glidersApi = useRuleGlidersAnalysis()
const { running: glidersRunning, done: glidersDone, total: glidersTotal, progress: glidersProgress, currentCode: glidersCurrentCode, found: glidersFound, stop: stopGlidersAnalysis } = glidersApi

const customSearchApi = useRuleCustomSearchAnalysis()
const { running: customRunning, done: customDone, total: customTotal, progress: customProgress, currentCode: customCurrentCode, found: customFound, stop: stopCustomSearch } = customSearchApi

const linesApi = useRuleLinesAnalysis()
const { running: linesRunning, done: linesDone, total: linesTotal, progress: linesProgress, currentCode: linesCurrentCode, found: linesFound, stop: stopLinesAnalysis } = linesApi

const chaosApi = useRuleChaosAnalysis()
const { running: chaosRunning, done: chaosDone, total: chaosTotal, progress: chaosProgress, currentCode: chaosCurrentCode, found: chaosFound, stop: stopChaosAnalysis } = chaosApi

const chaos2Api = useRuleChaos2Analysis()
const { running: chaos2Running, done: chaos2Done, total: chaos2Total, progress: chaos2Progress, currentCode: chaos2CurrentCode, found: chaos2Found, stop: stopChaos2Analysis } = chaos2Api

const allStatesApi = useRuleAllStatesAnalysis()
const { running: allStatesRunning, done: allStatesDone, total: allStatesTotal, progress: allStatesProgress, currentCode: allStatesCurrentCode, found: allStatesFound, stop: stopAllStatesAnalysis } = allStatesApi

const agentApi = useRuleAgentAnalysis()
const { running: agentRunning, done: agentDone, total: agentTotal, progress: agentProgress, currentCode: agentCurrentCode, found: agentFound, results: agentResults, stop: stopAgentAnalysis } = agentApi

const evolutionApi = useAgentEvolution()
const {
  running: evolutionRunning,
  generation: evolutionGeneration,
  totalGenerations: evolutionTotalGenerations,
  progress: evolutionProgress,
  height: evolutionHeight,
  calibrations: evolutionCalibrations,
  evaluations: evolutionEvaluations,
  uniqueRules: evolutionUniqueRules,
  exhausted: evolutionExhausted,
  bestFitness: evolutionBestFitness,
  bestReason: evolutionBestReason,
  averageFitness: evolutionAverageFitness,
  survivorCount: evolutionSurvivors,
  frozenCount: evolutionFrozen,
  populationCount: evolutionPopulation,
  rows: evolutionRows,
  stop: stopAgentEvolution,
} = evolutionApi

const treeApi = useAgentTreeSearch()
const {
  running: treeRunning,
  progress: treeProgress,
  evaluations: treeEvaluations,
  uniqueRules: treeUniqueRules,
  ruleBudget: treeBudget,
  height: treeHeight,
  calibrations: treeCalibrations,
  currentDepth: treeDepth,
  deepestDepth: treeDeepestDepth,
  rootCount: treeRoots,
  backtracks: treeBacktracks,
  exhausted: treeExhausted,
  bestFitness: treeBestFitness,
  bestReason: treeBestReason,
  rows: treeRows,
  logSize: treeLogSize,
  logEntries: treeLog,
  snapshotForGenome: treeSnapshotForGenome,
  stop: stopAgentTree,
} = treeApi

/** Opens the rule of a log line in the editor. */
function onOpenTreeLogEntry(entry: TreeLogEntry): void {
  const snapshot = treeSnapshotForGenome(entry.genome, entry.height)
  if (snapshot) {
    applyRuleSnapshot(snapshot)
  }
}

const subApi = useRuleSubAnalysis()
const { running: subRunning, done: subDone, total: subTotal, progress: subProgress, currentName: subCurrentName, found: subFound, results: subResults, stop: stopSubAnalysis } = subApi

const conservationApi = useRuleConservation({
  mode,
  stateCount,
  neighborhood,
  depth,
  codeValue,
  totalisticRule: currentTotalisticRule,
  ruleInputValue,
  applyRule: (rule) => applyRuleJson(rule),
  captureRuleSnapshot,
  applyRuleSnapshot,
})
const ca03Api = useCa03Rule({
  snapshot: captureRuleSnapshot,
  grid,
  noise,
  hasRandomTemplates: () => unref(stochasticOptions) !== null,
  applyRuleSnapshot,
  applySeed,
})
const { cycle: onRuleTableCycle } = useRuleTableEdit({
  snapshot: captureRuleSnapshot,
  randomTemplates: () => unref(stochasticOptions),
  cycleLegendCell: onLegendCellClick,
  applyRuleJson,
})
const {
  particle: conservationParticle,
  supported: conservationSupported,
  unsupportedText: conservationUnsupportedText,
  view: conservationView,
  canUndo: conservationCanUndo,
  lastChange: conservationLastChange,
  setParticle: setConservationParticle,
  makeConserving,
  undo: undoConserving,
} = conservationApi

onMounted(() => {
  initialize()
  // A rule link in the address wins over the defaults (rules themselves are not kept in localStorage).
  startShareLink()
})

type SideTab = 'controls' | 'tags' | 'famous'

/* Where the rule + initial-conditions blocks live: 'side' = in the tabbed side
   column (default), 'main' = the original full-width spot above the diagram. */
type ControlsPlacement = 'side' | 'main'
const CONTROLS_PLACEMENT_KEY = 'ca-controls-placement'

function readPlacement(): ControlsPlacement {
  try {
    return localStorage.getItem(CONTROLS_PLACEMENT_KEY) === 'main' ? 'main' : 'side'
  } catch {
    return 'side'
  }
}

const controlsPlacement = ref<ControlsPlacement>(readPlacement())
const controlsInSide = computed(() => controlsPlacement.value === 'side')
const activeSideTab = ref<SideTab>(controlsInSide.value ? 'controls' : 'tags')

/* The gallery (and its preview rendering) is mounted the first time its tab is
   opened, so it costs nothing at start-up; afterwards it is only hidden. */
const famousOpened = ref(false)
function openSideTab(tab: SideTab): void {
  activeSideTab.value = tab
  if (tab === 'famous') {
    famousOpened.value = true
  }
}

/** Makes a gallery rule the current one, the same way a tagged rule is opened. */
function onApplyFamousRule(rule: FamousRule): void {
  applyRuleSnapshot(famousRuleSnapshot(rule, captureRuleSnapshot()))
  const canvas = canvasRef.value
  if (canvas) {
    const box = canvas.getBoundingClientRect()
    if (box.bottom < 0 || box.top > window.innerHeight) {
      canvas.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }
}

function toggleControlsPlacement() {
  const next: ControlsPlacement = controlsPlacement.value === 'side' ? 'main' : 'side'
  controlsPlacement.value = next
  if (next === 'side' || activeSideTab.value === 'controls') {
    activeSideTab.value = next === 'side' ? 'controls' : 'tags'
  }
  try {
    localStorage.setItem(CONTROLS_PLACEMENT_KEY, next)
  } catch {
    /* storage unavailable - placement just won't persist */
  }
}

/* Bound in two possible places, so keep the (long) binding lists in one spot. */
const ruleControlsProps = computed(() => ({
  stateCount: unref(stateCount),
  mode: unref(mode),
  neighborhood: unref(neighborhood),
  depth: unref(depth),
  codeValue: unref(codeValue),
  codeText: unref(codeText),
  bigCode: unref(bigCode),
  codeMax: unref(codeMax),
  showCodeControl: unref(showCodeControl),
  canConvertToTemplate: unref(canConvertToTemplate),
  sliderLabelText: unref(sliderLabelText),
  ruleLabelText: unref(ruleLabelText),
  ruleStatusText: unref(ruleStatusText),
  ruleInputValue: unref(ruleInputValue),
  stochasticOptions: unref(stochasticOptions),
  emissionLabelText: unref(emissionLabelText),
  emissionStatusText: unref(emissionStatusText),
  emissionInputValue: unref(emissionInputValue),
  collisionMode: unref(collisionMode),
  collisionFixed: unref(collisionFixed),
  energyEnabled: unref(energyEnabled),
  initialEnergy: unref(initialEnergy),
  shareUrl: unref(shareUrl),
  shareWarning: unref(linkWarning),
}))

const ruleControlsHandlers = {
  setStateCount,
  setMode,
  setNeighborhood,
  setDepth,
  codeSliderInput: onCodeSliderInput,
  codeNumberInput: onCodeNumberInput,
  codeNumberChange: onCodeNumberChange,
  ruleInput: onRuleInput,
  convertToTemplate: convertTotalisticToTemplate,
  emissionInput: onEmissionInput,
  setCollisionMode,
  collisionFixedInput: onCollisionFixedInput,
  setEnergyEnabled,
  initialEnergyInput: onInitialEnergyInput,
  randomRule: onRandomRule,
  regen: run,
}

const initControlsProps = computed(() => ({
  init: unref(init),
  seedLabelText: unref(seedLabelText),
  seedInputValue: unref(seedInputValue),
  seedStatusText: unref(seedStatusText),
  seedPlaceholder: unref(seedPlaceholder),
  drawMode: unref(drawMode),
  drawState: unref(drawState),
  colors: unref(COL),
  height: unref(H),
  heightStatusText: unref(heightStatusText),
  width: unref(W),
  widthStatusText: unref(widthStatusText),
  noise: unref(noise),
  noiseStatusText: unref(noiseStatusText),
}))

const initControlsHandlers = {
  setInit,
  seedInput: onSeedInput,
  toggleDraw: seedDraw.toggleDrawMode,
  setDrawState: seedDraw.setDrawState,
  clearSeed: seedDraw.clearSeed,
  heightSliderInput: onHeightSliderInput,
  heightNumberInput: onHeightNumberInput,
  heightNumberChange: run,
  widthSliderInput: onWidthSliderInput,
  widthNumberInput: onWidthNumberInput,
  widthNumberChange: run,
  noiseSliderInput: onNoiseSliderInput,
  noiseNumberInput: onNoiseNumberInput,
  noiseNumberChange: run,
  noisePreset: onNoisePreset,
}

const {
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
} = useTagInteractions({
  mode, stateCount, neighborhood, depth, codeValue, totalisticRule: currentTotalisticRule,
  ruleInputValue, emissionInputValue, collisionMode, collisionFixed,
  captureRuleSnapshot, applyRuleSnapshot, tags: tagsApi,
})

const {
  onRunAnalysis,
  onRunFieldsAnalysis,
  onUndoFieldsFound,
  onClearFieldsTag,
  fieldsFoundRules,
  onRunGlidersAnalysis,
  onUndoGlidersFound,
  onClearGlidersTag,
  glidersFoundRules,
  onRunCustomSearch,
  onUndoCustomSearchFound,
  onClearCustomSearchTag,
  customSearchFoundRules,
  onRunLinesAnalysis,
  onUndoLinesFound,
  onClearLinesTag,
  linesFoundRules,
  onRunChaosAnalysis,
  onUndoChaosFound,
  onClearChaosTag,
  chaosFoundRules,
  onRunChaos2Analysis,
  onUndoChaos2Found,
  onClearChaos2Tag,
  chaos2FoundRules,
  onRunAllStatesAnalysis,
  onUndoAllStatesFound,
  onClearAllStatesTag,
  allStatesFoundRules,
  onRunAgentAnalysis,
  onUndoAgentFound,
  onClearAgentTag,
  agentFoundRules,
  onRunAgentEvolution,
  onTagEvolutionBest,
  onUndoEvolutionFound,
  onClearEvolutionTag,
  evolutionFoundRules,
  onRunAgentTree,
  onTagTreeBest,
  onDownloadTreeLog,
  onUndoTreeFound,
  onClearTreeTag,
  treeFoundRules,
  onRunSubAnalysis,
  onUndoSubFound,
  onClearSubTag,
  subFoundRules,
  onSelectSubRule,
} = useAnalysisRunners({
  stateCount,
  mode,
  neighborhood,
  depth,
  collisionMode,
  collisionFixed,
  applyRuleSnapshot,
  captureRuleSnapshot,
  tags: tagsApi,
  analysis: analysisApi,
  fields: fieldsApi,
  gliders: glidersApi,
  customSearch: customSearchApi,
  lines: linesApi,
  chaos: chaosApi,
  chaos2: chaos2Api,
  allStates: allStatesApi,
  agent: agentApi,
  agentEvolution: evolutionApi,
  agentTree: treeApi,
  sub: subApi,
})
</script>

<template>
  <div class="ca-wrap">
    <h2 class="sr-only">One-dimensional cellular automaton simulator with a configurable number of states, totalistic and local rules</h2>

    <div class="ca-layout">
    <div class="ca-main">

    <template v-if="!controlsInSide">
      <div class="ca-row">
        <RuleControls v-bind="ruleControlsProps" v-on="ruleControlsHandlers" />
      </div>
      <div class="ca-row">
        <InitControls v-bind="initControlsProps" v-on="initControlsHandlers" />
      </div>
    </template>

    <LegendPanel
      :colors="COL"
      :state-count="stateCount"
      :key-text="keyText"
      :legend-items="legendItems"
      :legend-mode-local="mode !== 'totalistic'"
      :mode="mode"
      :neighborhood="neighborhood"
      :depth="depth"
      :rule-input-value="ruleInputValue"
      :stochastic-options="stochasticOptions"
      @cell-click="onLegendCellClick"
      @apply-rule-json="(payload) => applyRuleJson(payload.rule, payload.options)"
    />

    <!-- <div class="ca-canvas-scroll"> -->
      <canvas
        ref="canvasRef"
        class="ca-canvas"
        :class="{ 'ca-canvas--draw': drawMode }"
        role="img"
        :aria-label="drawMode
          ? 'Spatiotemporal diagram of the cellular automaton; drawing mode: drag along the top edge to set the initial row'
          : 'Spatiotemporal diagram of the cellular automaton'"
        @pointerdown="seedDraw.onPointerDown"
        @pointermove="seedDraw.onPointerMove"
        @pointerup="seedDraw.onPointerUp"
        @pointercancel="seedDraw.onPointerUp"
      ></canvas>
    <!-- </div> -->

    <div class="ca-row">
      <div class="ca-control">
        <label class="ca-label">Continue simulating</label>
        <div class="ca-inline">
          <input
            class="ca-number"
            type="number"
            min="1"
            max="5000"
            step="1"
            :value="extraRows"
            aria-label="Continue simulating: number of generations"
            @input="onExtraRowsInput"
          />
          <button type="button" @click="continueSimulation">continue {{ extraRows }} generations</button>
        </div>
        <div class="ca-meter">adds generations past the last row, without restarting from the initial row</div>
      </div>
    </div>

    <div class="ca-row">
      <ViewPanel
        :grid="grid"
        :states="stateCount"
        :colors="COL"
      />
    </div>

    <div class="ca-row">
      <RenderPanel :render-context="getRenderContext" />
    </div>
    </div>

    <div class="ca-side">
    <div class="ca-tabs" role="tablist">
      <template v-if="controlsInSide">
        <button
          type="button"
          role="tab"
          class="ca-tab"
          :class="{ 'ca-tab--active': activeSideTab === 'controls' }"
          :aria-selected="activeSideTab === 'controls'"
          @click="openSideTab('controls')"
        >Rule &amp; initial conditions</button>
      </template>
      <button
        type="button"
        role="tab"
        class="ca-tab"
        :class="{ 'ca-tab--active': activeSideTab === 'tags' }"
        :aria-selected="activeSideTab === 'tags'"
        @click="openSideTab('tags')"
      >Tags &amp; analysis</button>
      <button
        type="button"
        role="tab"
        class="ca-tab"
        :class="{ 'ca-tab--active': activeSideTab === 'famous' }"
        :aria-selected="activeSideTab === 'famous'"
        @click="openSideTab('famous')"
      >Famous rules</button>
      <button
        type="button"
        class="ca-tab ca-layout-toggle"
        :title="controlsInSide
          ? 'Move the rule and initial-conditions blocks back above the diagram'
          : 'Move the rule and initial-conditions blocks into the side tabs'"
        @click="toggleControlsPlacement"
      >{{ controlsInSide ? 'old layout' : 'tabbed layout' }}</button>
    </div>

    <div v-if="controlsInSide" v-show="activeSideTab === 'controls'" class="ca-tab-panel ca-controls-tab" role="tabpanel">
      <RuleControls v-bind="ruleControlsProps" v-on="ruleControlsHandlers" />
      <InitControls v-bind="initControlsProps" v-on="initControlsHandlers" />
    </div>

    <div v-if="famousOpened" v-show="activeSideTab === 'famous'" class="ca-tab-panel" role="tabpanel">
      <div class="ca-row">
        <FamousRulesPanel
          :mode="mode"
          :state-count="stateCount"
          :neighborhood="neighborhood"
          :depth="depth"
          :code-value="codeValue"
          @apply="onApplyFamousRule"
        />
      </div>
    </div>

    <div v-show="activeSideTab === 'tags'" class="ca-tab-panel" role="tabpanel">
    <div class="ca-row">
      <TagsPanel
        :tags="tags"
        :current-rule-tags="currentRuleTags"
        :tag-counts="tagCounts"
        :active-tag="activeTag"
        :rules-for-active-tag="rulesForActiveTag"
        :active-index="activeIndex"
        :nav-status-text="navStatusText"
        :tag-test-results="tagTestResults"
        @add-tag="addTag"
        @rename-tag="renameTag"
        @delete-tag="deleteTag"
        @toggle-tag="onToggleTag"
        @browse-tag="onBrowseTag"
        @close-browse="closeBrowse"
        @delete-rule="deleteRule"
        @next-rule="onNextTaggedRule"
        @prev-rule="onPrevTaggedRule"
        @jump-to-rule="onJumpToTaggedRule"
        @export-file="exportToFile"
        @import-file="onImportFile"
        @test-rule="onTestRuleTags"
        @apply-test-tag="onApplyTestTag"
      />
    </div>

    <div class="ca-row">
      <ConservationPanel
        :state-count="stateCount"
        :colors="COL"
        :particle="conservationParticle"
        :supported="conservationSupported"
        :unsupported-text="conservationUnsupportedText"
        :view="conservationView"
        :can-undo="conservationCanUndo"
        :last-change="conservationLastChange"
        :has-random-templates="stochasticOptions !== null"
        @set-particle="setConservationParticle"
        @make-conserving="makeConserving"
        @undo="undoConserving"
      />
    </div>

    <div class="ca-row"><RulePassportPanel :api="ca03Api" :tags="currentRuleTags" /></div>
    <div class="ca-row">
      <RuleTablePanel :api="ca03Api" :colors="COL" :random-templates="stochasticOptions" @cycle="onRuleTableCycle" />
    </div>
    <div class="ca-row"><RuleMetricsPanel :api="ca03Api" /></div>
    <div class="ca-row"><EnsemblePanel :api="ca03Api" /></div>
    <div class="ca-row"><InverseDynamicsPanel :api="ca03Api" /></div>
    <div class="ca-row"><BasinFieldPanel :api="ca03Api" /></div>
    <div class="ca-row"><RuleFormulaPanel :api="ca03Api" /></div>
    <div class="ca-row"><GollyExchangePanel :api="ca03Api" /></div>

    <div class="ca-row">
      <AnalysisPanel
        :state-count="stateCount"
        :mode="mode"
        :code-max="codeMax"
        :running="analysisRunning"
        :done="analysisDone"
        :total="analysisTotal"
        :progress="analysisProgress"
        :current-code="analysisCurrentCode"
        :counts="analysisCounts"
        :tags="tags"
        :tag-counts="tagCounts"
        :rules="rules"
        @run="onRunAnalysis"
        @stop="stopAnalysis"
      />
    </div>

    <div class="ca-row">
      <FieldsAnalysisPanel
        :state-count="stateCount"
        :mode="mode"
        :code-max="codeMax"
        :running="fieldsRunning"
        :done="fieldsDone"
        :total="fieldsTotal"
        :progress="fieldsProgress"
        :current-code="fieldsCurrentCode"
        :found="fieldsFound"
        :can-undo-found="fieldsFoundRules.length > 0"
        :tags="tags"
        :tag-counts="tagCounts"
        :rules="rules"
        @run="onRunFieldsAnalysis"
        @stop="stopFieldsAnalysis"
        @undo-found="onUndoFieldsFound"
        @clear-tag="onClearFieldsTag"
      />
    </div>

    <div class="ca-row">
      <GlidersAnalysisPanel
        :state-count="stateCount"
        :mode="mode"
        :code-max="codeMax"
        :running="glidersRunning"
        :done="glidersDone"
        :total="glidersTotal"
        :progress="glidersProgress"
        :current-code="glidersCurrentCode"
        :found="glidersFound"
        :can-undo-found="glidersFoundRules.length > 0"
        :tags="tags"
        :tag-counts="tagCounts"
        :rules="rules"
        @run="onRunGlidersAnalysis"
        @stop="stopGlidersAnalysis"
        @undo-found="onUndoGlidersFound"
        @clear-tag="onClearGlidersTag"
      />
    </div>

    <div class="ca-row">
      <CustomSearchPanel
        :state-count="stateCount"
        :mode="mode"
        :code-max="codeMax"
        :running="customRunning"
        :done="customDone"
        :total="customTotal"
        :progress="customProgress"
        :current-code="customCurrentCode"
        :found="customFound"
        :can-undo-found="customSearchFoundRules.length > 0"
        :tags="tags"
        :tag-counts="tagCounts"
        :rules="rules"
        @run="onRunCustomSearch"
        @stop="stopCustomSearch"
        @undo-found="onUndoCustomSearchFound"
        @clear-tag="onClearCustomSearchTag"
      />
    </div>

    <div class="ca-row">
      <LinesAnalysisPanel
        :state-count="stateCount"
        :mode="mode"
        :code-max="codeMax"
        :running="linesRunning"
        :done="linesDone"
        :total="linesTotal"
        :progress="linesProgress"
        :current-code="linesCurrentCode"
        :found="linesFound"
        :can-undo-found="linesFoundRules.length > 0"
        :tags="tags"
        :tag-counts="tagCounts"
        :rules="rules"
        @run="onRunLinesAnalysis"
        @stop="stopLinesAnalysis"
        @undo-found="onUndoLinesFound"
        @clear-tag="onClearLinesTag"
      />
    </div>

    <div class="ca-row">
      <ChaosAnalysisPanel
        :state-count="stateCount"
        :mode="mode"
        :code-max="codeMax"
        :running="chaosRunning"
        :done="chaosDone"
        :total="chaosTotal"
        :progress="chaosProgress"
        :current-code="chaosCurrentCode"
        :found="chaosFound"
        :can-undo-found="chaosFoundRules.length > 0"
        :tags="tags"
        :tag-counts="tagCounts"
        :rules="rules"
        @run="onRunChaosAnalysis"
        @stop="stopChaosAnalysis"
        @undo-found="onUndoChaosFound"
        @clear-tag="onClearChaosTag"
      />
    </div>

    <div class="ca-row">
      <Chaos2AnalysisPanel
        :state-count="stateCount"
        :mode="mode"
        :code-max="codeMax"
        :running="chaos2Running"
        :done="chaos2Done"
        :total="chaos2Total"
        :progress="chaos2Progress"
        :current-code="chaos2CurrentCode"
        :found="chaos2Found"
        :can-undo-found="chaos2FoundRules.length > 0"
        :tags="tags"
        :tag-counts="tagCounts"
        :rules="rules"
        @run="onRunChaos2Analysis"
        @stop="stopChaos2Analysis"
        @undo-found="onUndoChaos2Found"
        @clear-tag="onClearChaos2Tag"
      />
    </div>

    <div class="ca-row">
      <AllStatesAnalysisPanel
        :state-count="stateCount"
        :mode="mode"
        :code-max="codeMax"
        :running="allStatesRunning"
        :done="allStatesDone"
        :total="allStatesTotal"
        :progress="allStatesProgress"
        :current-code="allStatesCurrentCode"
        :found="allStatesFound"
        :can-undo-found="allStatesFoundRules.length > 0"
        :tags="tags"
        :tag-counts="tagCounts"
        :rules="rules"
        @run="onRunAllStatesAnalysis"
        @stop="stopAllStatesAnalysis"
        @undo-found="onUndoAllStatesFound"
        @clear-tag="onClearAllStatesTag"
      />
    </div>

    <div class="ca-row">
      <AgentAnalysisPanel
        :state-count="stateCount"
        :mode="mode"
        :code-max="codeMax"
        :running="agentRunning"
        :done="agentDone"
        :total="agentTotal"
        :progress="agentProgress"
        :current-code="agentCurrentCode"
        :found="agentFound"
        :can-undo-found="agentFoundRules.length > 0"
        :tags="tags"
        :tag-counts="tagCounts"
        :rules="rules"
        :results="agentResults"
        @run="onRunAgentAnalysis"
        @stop="stopAgentAnalysis"
        @undo-found="onUndoAgentFound"
        @clear-tag="onClearAgentTag"
        @select-rule="applyRuleSnapshot"
      />
    </div>

    <div class="ca-row">
      <AgentEvolutionPanel
        :state-count="stateCount"
        :mode="mode"
        :neighborhood="neighborhood"
        :depth="depth"
        :running="evolutionRunning"
        :generation="evolutionGeneration"
        :total-generations="evolutionTotalGenerations"
        :progress="evolutionProgress"
        :current-height="evolutionHeight"
        :calibrations="evolutionCalibrations"
        :evaluations="evolutionEvaluations"
        :unique-rules="evolutionUniqueRules"
        :exhausted="evolutionExhausted"
        :best-fitness="evolutionBestFitness"
        :best-reason="evolutionBestReason"
        :average-fitness="evolutionAverageFitness"
        :survivor-count="evolutionSurvivors"
        :frozen-count="evolutionFrozen"
        :population-count="evolutionPopulation"
        :rows="evolutionRows"
        :can-undo-found="evolutionFoundRules.length > 0"
        :found-count="evolutionFoundRules.length"
        :tags="tags"
        :tag-counts="tagCounts"
        @run="onRunAgentEvolution"
        @stop="stopAgentEvolution"
        @tag-best="onTagEvolutionBest"
        @undo-found="onUndoEvolutionFound"
        @clear-tag="onClearEvolutionTag"
        @select-rule="applyRuleSnapshot"
      />
    </div>

    <div class="ca-row">
      <AgentTreeSearchPanel
        :state-count="stateCount"
        :mode="mode"
        :neighborhood="neighborhood"
        :depth="depth"
        :running="treeRunning"
        :progress="treeProgress"
        :evaluations="treeEvaluations"
        :unique-rules="treeUniqueRules"
        :rule-budget="treeBudget"
        :current-height="treeHeight"
        :calibrations="treeCalibrations"
        :current-depth="treeDepth"
        :deepest-depth="treeDeepestDepth"
        :root-count="treeRoots"
        :backtracks="treeBacktracks"
        :exhausted="treeExhausted"
        :best-fitness="treeBestFitness"
        :best-reason="treeBestReason"
        :rows="treeRows"
        :log-size="treeLogSize"
        :log="treeLog"
        :can-undo-found="treeFoundRules.length > 0"
        :found-count="treeFoundRules.length"
        :tags="tags"
        :tag-counts="tagCounts"
        @run="onRunAgentTree"
        @stop="stopAgentTree"
        @tag-best="onTagTreeBest"
        @download-log="onDownloadTreeLog"
        @undo-found="onUndoTreeFound"
        @clear-tag="onClearTreeTag"
        @select-entry="onOpenTreeLogEntry"
      />
    </div>

    <div class="ca-row">
      <SubAnalysisPanel
        :state-count="stateCount"
        :mode="mode"
        :code-max="codeMax"
        :tags="tags"
        :tag-counts="tagCounts"
        :rules="rules"
        :running="subRunning"
        :done="subDone"
        :total="subTotal"
        :progress="subProgress"
        :current-code="0"
        :current-name="subCurrentName"
        :found="subFound"
        :can-undo-found="subFoundRules.length > 0"
        :results="subResults"
        @run="onRunSubAnalysis"
        @stop="stopSubAnalysis"
        @select-rule="onSelectSubRule"
        @undo-found="onUndoSubFound"
        @clear-tag="onClearSubTag"
      />
    </div>
    </div>
    </div>
    </div>
  </div>
</template>
