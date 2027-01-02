import { ref, reactive, computed } from 'vue'
import { CA_WIDTH, statePalette } from '../constants/ca'
import {
  getConfig,
  sanitizeStateString,
  padRight,
  buildLocalRuleFromTotalistic,
  localRuleToCode,
  codeToLocalRule,
  normalizeStateCount,
  normalizeNeighborhood,
  normalizeDepth,
  canMaterializeLocal,
  localCodeExceedsSafeInteger,
  randomLocalRule,
  cycleLocalRuleDigit,
  cycleTotalisticDigit,
  totalisticCodeExceedsSafeInteger,
  totalisticCodeToRule,
  normalizeTotalisticRule,
  totalisticRuleToCodeString,
  totalisticCodeStringToRule,
  totalisticCodeText,
  totalisticMaxString,
  randomTotalisticRule,
  cycleTotalisticRuleDigit,
  stateChar,
  defaultEmissionRule,
  emissionDigits,
  sanitizeEmissionRule,
  descendantsCodeMax,
  clampCollisionFixed,
  DEFAULT_COLLISION_MODE,
  DEFAULT_COLLISION_FIXED,
} from '../utils/caMath'
import type { CaConfig, InitMode, RuleMode, RuleSnapshot, StochasticRule } from '../types/ca'
import { normalizeSeed } from '../utils/caSeedPattern'
import { stochasticTable, type StochasticTable } from '../utils/caRuleJson'
import type { ShareLinkState } from '../utils/caShareLink'
import { useCaDescendantsRule } from './useCaDescendantsRule'
import { useCaCanvasRender } from './useCaCanvasRender'
import { useCaStatusText } from './useCaStatusText'
import { useCaSizeControls } from './useCaSizeControls'

/** Reads the current value out of an input `Event` target. */
function inputValue(event: Event): string {
  return (event.target as HTMLInputElement).value
}

/**
 * Encapsulates all state and behaviour of the multi-state cellular
 * automaton explorer: rule selection (totalistic or local), initial
 * conditions, canvas rendering and the derived UI text/legend data.
 */
export function useCellularAutomaton() {
  const H = ref(220)
  const W = ref(CA_WIDTH)
  const mode = ref<RuleMode>('local') // 'totalistic' | 'local' | 'descendants'
  const stateCount = ref(2) // 2..MAX_STATE_COUNT (anything above 5 is experimental)
  const neighborhood = ref(3) // 3 | 5 | 7 cells read from the previous row (totalistic/local only)
  const depth = ref(1) // how many previous rows the rule depends on (1 = classic; totalistic/local only)
  const init = ref<InitMode>('single') // 'single' | 'random' | 'custom'
  const noise = ref(0) // 0-100, % of cells on each step get a random value against the rule

  const totalisticCodes = reactive<Record<number, number>>({ 2: 6, 3: 1155, 4: 0, 5: 0 })
  // Totalistic rules whose code exceeds 2^53 (many cells/rows/states) are kept
  // here as a digit table (index = neighbor sum) instead of a lossy number; a
  // non-empty entry overrides `totalisticCodes` for that state count.
  const totalisticRules = reactive<Record<number, string>>({})
  const localRules = reactive<Record<number, string>>({ 2: '', 3: '', 4: '', 5: '' })
  const localRuleDirty = reactive<Record<number, boolean>>({ 2: false, 3: false, 4: false, 5: false })
  const seedValues = reactive<Record<number, string>>({ 2: '', 3: '', 4: '', 5: '' })

  const ruleInputValue = ref('')
  const seedInputValue = ref('')
  const codeValue = ref(1155)
  /** The code as exact decimal text (a totalistic code past 2^53 is not a safe number). */
  const codeText = ref('1155')

  /**
   * Templates whose output is drawn at random from several states (written as
   * `"120": [1, 0]` in the JSON rule editor). They stay tied to the exact local
   * rule string they were applied to, so editing the rule any other way (legend
   * clicks, the rule input, a new code, a different state count) silently drops
   * them instead of leaving invisible randomness behind.
   */
  const stochasticRule = ref<StochasticRule | null>(null)

  const sliderLabelText = ref('')
  const codeMax = ref(2186)

  /** Colours of the current state set (index = state value), used by the legend/view panels. */
  const palette = computed(() => statePalette(stateCount.value))

  /**
   * Makes sure the per-state-count dictionaries have an entry for `count`.
   * They are pre-filled for the curated 2-5 counts; custom counts are created
   * on demand the first time the user selects them.
   */
  function ensureStateEntries(count: number): void {
    if (totalisticCodes[count] === undefined) {
      totalisticCodes[count] = 0
    }
    if (localRules[count] === undefined) {
      localRules[count] = ''
    }
    if (localRuleDirty[count] === undefined) {
      localRuleDirty[count] = false
    }
    if (seedValues[count] === undefined) {
      seedValues[count] = ''
    }
  }

  // "Descendants" rule mode: per-state emission rules + collision strategy + energy toggle.
  const descendants = useCaDescendantsRule(stateCount, { mode, refresh, setMode })
  const {
    emissionRules, collisionMode, collisionFixed, energyEnabled, initialEnergy,
    emissionInputValue, emissionLabelText, emissionStatusText,
    currentEmissionRule, currentEmissionTable, currentCollisionFixed,
    storeCurrentEmission, updateDescendantsStatus, syncDescendantsInputs, setInitialEnergy,
    onRandomEmission, onLegendEmissionCellClick,
    onEmissionInput, setCollisionMode, setCollisionFixed, onCollisionFixedInput, setEnergyEnabled,
  } = descendants

  // The numeric rule code is only meaningful while it fits in a JS double.
  // For local rules with 4+ states the code space (states^(states^3)) overflows
  // that precision, so the code slider/input would show a bogus float in
  // scientific notation — hide it and let the rule string input be the editor.
  // Descendants mode has no single numeric code at all, so it hides it too.
  const showCodeControl = computed(
    () =>
      mode.value === 'totalistic' ||
      (mode.value === 'local' && !localCodeExceedsSafeInteger(stateCount.value, neighborhood.value, depth.value))
  )

  /**
   * Totalistic codes past 2^53 (e.g. 2 states with 7 cells x 8 rows): the code
   * field then edits the exact decimal text and has no slider.
   */
  const bigCode = computed(
    () => mode.value === 'totalistic' && totalisticCodeExceedsSafeInteger(stateCount.value, neighborhood.value, depth.value)
  )

  /** The totalistic digit table while codes exceed 2^53; undefined when the numeric code is the rule. */
  function currentTotalisticRule(): string | undefined {
    if (!totalisticCodeExceedsSafeInteger(stateCount.value, neighborhood.value, depth.value)) {
      return undefined
    }
    return (
      totalisticRules[stateCount.value] ||
      totalisticCodeToRule(totalisticCodes[stateCount.value] || 0, stateCount.value, neighborhood.value, depth.value)
    )
  }

  /** Stores a totalistic rule given as a digit table (the representation for codes past 2^53). */
  function setTotalisticRule(rule: string): void {
    totalisticRules[stateCount.value] = normalizeTotalisticRule(rule, stateCount.value, neighborhood.value, depth.value)
    totalisticCodes[stateCount.value] = 0
  }

  /**
   * After the shape (states, cells, rows) changed: clamps the totalistic rule
   * into the new code range and switches it between the numeric code and the
   * digit table, depending on whether the new codes still fit in a double.
   */
  function fitTotalisticToShape(): void {
    const count = stateCount.value
    const stored = totalisticRules[count]
    if (stored) {
      if (totalisticCodeExceedsSafeInteger(count, neighborhood.value, depth.value)) {
        totalisticRules[count] = normalizeTotalisticRule(stored, count, neighborhood.value, depth.value)
      } else {
        totalisticCodes[count] = Number(totalisticRuleToCodeString(stored, count, neighborhood.value, depth.value))
        totalisticRules[count] = ''
      }
      return
    }
    const config = activeConfig()
    if (totalisticCodes[count] > config.totalisticMax) {
      totalisticCodes[count] = config.totalisticMax
    }
  }

  /**
   * A totalistic rule can always be rewritten as an equivalent "by templates"
   * (local) rule — as long as the template table is small enough to be
   * materialized (see {@link canMaterializeLocal}).
   */
  const canConvertToTemplate = computed(
    () => mode.value === 'totalistic' && canMaterializeLocal(getConfig(stateCount.value, neighborhood.value, depth.value))
  )

  const seedPlaceholder = computed(() => {
    if (stateCount.value === 2) {
      return 'e.g. 00011100101'
    }
    let sample = ''
    for (let digit = 0; digit < stateCount.value; digit++) {
      sample += stateChar(digit).repeat(2)
    }
    return `e.g. ${sample}0`
  })

  function activeConfig(): CaConfig {
    return getConfig(stateCount.value, neighborhood.value, depth.value)
  }

  function currentLocalRule(): string {
    const config = activeConfig()
    const clean = sanitizeStateString(ruleInputValue.value, config.localDigits, stateCount.value)
    // Only pad to the full length when it is small enough to materialize; for
    // very large multi-row rules the un-filled neighborhoods are treated as 0.
    return canMaterializeLocal(config) ? padRight(clean, config.localDigits) : clean
  }

  /** The random-choice options, but only while they still belong to the current local rule. */
  const currentStochasticOptions = computed<Record<string, string> | null>(() => {
    const stochastic = stochasticRule.value
    if (!stochastic || mode.value !== 'local') {
      return null
    }
    return stochastic.rule === currentLocalRule() ? stochastic.options : null
  })

  function currentStochastic(): StochasticTable | null {
    return stochasticTable(currentStochasticOptions.value)
  }

  /** Filesystem-safe label describing the current rule, used to name exported files (e.g. large-image PNG downloads). */
  function currentRuleLabel(): string {
    const states = stateCount.value
    if (mode.value === 'totalistic') {
      const code = totalisticCodeText(totalisticCodes[states], currentTotalisticRule(), states)
      return `${states}s-totalistic-${code.length > 40 ? `${code.slice(0, 40)}-${code.length}d` : code}`
    }
    if (mode.value === 'descendants') {
      const collision = collisionMode.value === 'fixed' ? `fixed${currentCollisionFixed()}` : collisionMode.value
      return `${states}s-descendants-${currentEmissionRule()}-${collision}`
    }
    const rule = currentLocalRule()
    const shortRule = rule.length > 40 ? `${rule.slice(0, 40)}-${rule.length}d` : rule
    return `${states}s-local-${shortRule}`
  }

  function activeCodeMax(): number {
    const config = activeConfig()
    if (mode.value === 'descendants') {
      return descendantsCodeMax(stateCount.value)
    }
    return mode.value === 'totalistic' ? config.totalisticMax : Math.pow(config.states, config.localDigits) - 1
  }

  function activeCodeValue(): number {
    if (mode.value === 'totalistic') {
      // Past 2^53 the number would be rounded: the exact code is `codeText`.
      return bigCode.value ? 0 : totalisticCodes[stateCount.value]
    }
    // No code control to show (descendants, or a local code past 2^53): skip the
    // conversion, which pads the rule to all `states^(cells*depth)` digits.
    if (!showCodeControl.value) {
      return 0
    }
    return localRuleToCode(currentLocalRule(), stateCount.value, neighborhood.value, depth.value)
  }

  function setActiveCode(value: number): void {
    const nextValue = Math.max(0, Math.min(activeCodeMax(), Math.floor(value)))
    if (mode.value === 'totalistic') {
      totalisticCodes[stateCount.value] = nextValue
      totalisticRules[stateCount.value] = ''
      syncLocalRule(false)
      return
    }
    localRules[stateCount.value] = codeToLocalRule(nextValue, stateCount.value, neighborhood.value, depth.value)
    localRuleDirty[stateCount.value] = true
    ruleInputValue.value = localRules[stateCount.value]
  }

  function storeCurrentRule(): void {
    localRules[stateCount.value] = sanitizeStateString(ruleInputValue.value, activeConfig().localDigits, stateCount.value)
  }

  function storeCurrentSeed(): void {
    seedValues[stateCount.value] = normalizeSeed(seedInputValue.value, W.value, stateCount.value)
  }

  // Derived label/status text for the rule editor, seed editor and legend.
  const statusText = useCaStatusText({
    mode, stateCount, W, ruleInputValue, seedInputValue, localRules, seedValues, totalisticCodes, currentTotalisticRule,
    activeConfig, currentLocalRule, currentEmissionTable,
  })
  const { ruleLabelText, ruleStatusText, seedLabelText, seedStatusText, legendItems, keyText, updateRuleStatus, updateSeedStatus, drawLegend } =
    statusText

  // The on-screen canvas: rendered grid, run/continue-simulating actions and
  // the large-image export context builder.
  const canvasRender = useCaCanvasRender({
    W, H, mode, stateCount, noise, init, seedInputValue, depth, totalisticCodes, currentTotalisticRule,
    collisionMode, energyEnabled, initialEnergy,
    activeConfig, currentLocalRule, currentStochastic, currentEmissionTable, currentCollisionFixed, currentRuleLabel,
  })
  const { canvasRef, extraRows, grid, run, continueSimulation, onExtraRowsInput, getRenderContext } = canvasRender

  // Height/width/noise clamping, status text and their input handlers.
  const sizeControls = useCaSizeControls({ H, W, noise, run })
  const {
    heightStatusText, widthStatusText, noiseStatusText,
    onHeightSliderInput, onHeightNumberInput, onWidthSliderInput, onWidthNumberInput,
    onNoiseSliderInput, onNoiseNumberInput, onNoisePreset,
  } = sizeControls

  function syncLocalRule(force: boolean): void {
    if (force || !localRuleDirty[stateCount.value]) {
      localRules[stateCount.value] = buildLocalRuleFromTotalistic(
        totalisticCodes[stateCount.value],
        stateCount.value,
        neighborhood.value,
        depth.value,
        currentTotalisticRule()
      )
    }
    ruleInputValue.value = localRules[stateCount.value]
    updateRuleStatus()
  }

  function updateStateUI(): void {
    const config = activeConfig()
    codeMax.value = activeCodeMax()
    sliderLabelText.value =
      mode.value === 'totalistic'
        ? `Code totalistic (0-${bigCode.value ? totalisticMaxString(config.states, config.neighborhood, config.depth) : config.totalisticMax})`
        : `Local rule code (0-${codeMax.value})`
  }

  function refresh(): void {
    updateStateUI()
    updateRuleStatus()
    updateDescendantsStatus()
    codeValue.value = activeCodeValue()
    codeText.value =
      mode.value === 'totalistic'
        ? totalisticCodeText(totalisticCodes[stateCount.value], currentTotalisticRule(), stateCount.value)
        : String(codeValue.value)
    updateSeedStatus()
    drawLegend(depth.value)
    run()
  }

  function onCodeSliderInput(event: Event): void {
    setActiveCode(parseInt(inputValue(event), 10))
    refresh()
  }

  function onCodeNumberInput(event: Event): void {
    const raw = inputValue(event)
    if (raw === '') {
      return
    }
    if (bigCode.value) {
      // The exact decimal code, parsed as a BigInt: parseInt would round it
      // (or read "1.57e+27" as 1).
      const rule = totalisticCodeStringToRule(raw, stateCount.value, neighborhood.value, depth.value)
      if (rule === null) {
        return
      }
      setTotalisticRule(rule)
      syncLocalRule(false)
      refresh()
      return
    }
    // A number field also takes "1e20": parseInt would read that as 1.
    const nextValue = Number(raw)
    if (isNaN(nextValue)) {
      return
    }
    setActiveCode(nextValue)
    refresh()
  }

  /** Puts the code back in the field: Vue leaves typed text alone when the code itself did not change. */
  function onCodeNumberChange(event?: Event): void {
    refresh()
    if (event) {
      ;(event.target as HTMLInputElement).value = bigCode.value ? codeText.value : String(codeValue.value)
    }
  }

  function onRuleInput(event: Event): void {
    ruleInputValue.value = inputValue(event)
    localRuleDirty[stateCount.value] = true
    storeCurrentRule()
    updateRuleStatus()
    if (mode.value !== 'local') {
      setMode('local')
      return
    }
    refresh()
  }

  /**
   * Applies a local rule string produced by the JSON rule editor, together with
   * the templates that draw their output at random. Behaves like a manual edit
   * of the rule input: the rule becomes hand-made ("dirty") and the explorer
   * switches to "by templates" mode.
   */
  function applyRuleJson(rule: string, options: Record<string, string> | null = null): void {
    const clean = sanitizeStateString(rule, activeConfig().localDigits, stateCount.value)
    ruleInputValue.value = clean
    localRules[stateCount.value] = clean
    localRuleDirty[stateCount.value] = true
    stochasticRule.value = options && Object.keys(options).length > 0 ? { rule: currentLocalRule(), options } : null
    updateRuleStatus()
    if (mode.value !== 'local') {
      setMode('local')
      return
    }
    refresh()
  }

  function onSeedInput(event: Event): void {
    applySeed(inputValue(event))
  }

  /** Makes `seed` (state digits) the custom first row and redraws. */
  function applySeed(seed: string): void {
    seedInputValue.value = seed
    storeCurrentSeed()
    updateSeedStatus()
    init.value = 'custom'
    run()
  }

  /**
   * Clicking a legend square steps that cell's output value to the next
   * state (wrapping back to 0): the neighbor-sum output in totalistic mode,
   * or the local rule digit at that neighborhood index in local mode.
   * Right-clicking steps to the previous state instead (direction -1).
   */
  function onLegendCellClick(index: number, direction: 1 | -1 = 1): void {
    const bigRule = mode.value === 'totalistic' ? currentTotalisticRule() : undefined
    if (bigRule !== undefined) {
      setTotalisticRule(cycleTotalisticRuleDigit(bigRule, stateCount.value, index, neighborhood.value, depth.value, direction))
      syncLocalRule(false)
    } else if (mode.value === 'totalistic') {
      totalisticCodes[stateCount.value] = cycleTotalisticDigit(
        totalisticCodes[stateCount.value],
        stateCount.value,
        index,
        neighborhood.value,
        depth.value,
        direction
      )
      syncLocalRule(false)
    } else if (mode.value === 'descendants') {
      onLegendEmissionCellClick(index, direction)
    } else {
      stochasticRule.value = null
      const nextRule = cycleLocalRuleDigit(currentLocalRule(), stateCount.value, index, neighborhood.value, depth.value, direction)
      ruleInputValue.value = nextRule
      localRules[stateCount.value] = nextRule
      localRuleDirty[stateCount.value] = true
      updateRuleStatus()
    }
    refresh()
  }

  function onRandomRule(): void {
    const config = activeConfig()
    if (bigCode.value) {
      // A random double past 2^53 has its low digits (smallest sums) always 0.
      setTotalisticRule(randomTotalisticRule(config.states, config.neighborhood, config.depth))
      syncLocalRule(false)
    } else if (mode.value === 'totalistic') {
      totalisticCodes[stateCount.value] = Math.floor(Math.random() * (config.totalisticMax + 1))
      syncLocalRule(false)
    } else if (mode.value === 'descendants') {
      onRandomEmission()
    } else {
      // At most LOCAL_MATERIALIZE_LIMIT digits; the rest read as 0, as for a typed rule.
      const randomRule = randomLocalRule(config.states, config.neighborhood, config.depth)
      ruleInputValue.value = randomRule
      localRules[stateCount.value] = randomRule
      localRuleDirty[stateCount.value] = true
      updateRuleStatus()
    }
    refresh()
  }

  function onInitialEnergyInput(event: Event): void {
    const raw = inputValue(event)
    if (raw === '') {
      return
    }
    const nextValue = parseInt(raw, 10)
    if (isNaN(nextValue)) {
      return
    }
    setInitialEnergy(nextValue)
    run()
  }

  function setInit(nextInit: InitMode): void {
    init.value = nextInit
    run()
  }

  /**
   * Switches the neighborhood size (3, 5 or 7 cells read from the previous row)
   * for totalistic/local rules. Rebuilds the local rule from the current
   * totalistic code (unless the user has edited it by hand) and clamps the
   * totalistic code into the new range, then re-renders.
   */
  function setNeighborhood(next: number): void {
    const n = normalizeNeighborhood(next)
    if (n === neighborhood.value) {
      return
    }
    storeCurrentRule()
    neighborhood.value = n
    fitTotalisticToShape()
    syncLocalRule(false)
    refresh()
  }

  /**
   * Switches how many previous rows the rule depends on (1 = classic; N reads
   * the last N rows). Like {@link setNeighborhood} it rebuilds the local rule
   * from the totalistic code (unless hand-edited) and clamps the totalistic code
   * into the new, larger range, then re-renders.
   */
  function setDepth(next: number): void {
    const d = normalizeDepth(next)
    if (d === depth.value) {
      return
    }
    storeCurrentRule()
    depth.value = d
    fitTotalisticToShape()
    syncLocalRule(false)
    refresh()
  }

  /**
   * Expands the current totalistic rule into its equivalent per-neighborhood
   * template (local) rule and switches to "by templates" mode, so every
   * neighborhood can be edited individually. Overwrites the local rule stored
   * for the current state count, including hand-made edits.
   */
  function convertTotalisticToTemplate(): void {
    if (!canConvertToTemplate.value) {
      return
    }
    syncLocalRule(true)
    localRuleDirty[stateCount.value] = true
    setMode('local')
  }

  function setMode(nextMode: RuleMode): void {
    mode.value = nextMode
    if (nextMode === 'descendants') {
      syncDescendantsInputs()
    }
    refresh()
  }

  function setStateCount(nextCount: number): void {
    const count = normalizeStateCount(nextCount)
    if (count === stateCount.value) {
      return
    }
    storeCurrentRule()
    storeCurrentSeed()
    storeCurrentEmission()
    ensureStateEntries(count)
    stateCount.value = count
    // The code or digit table may have been stored under another cells/rows shape.
    fitTotalisticToShape()
    ruleInputValue.value = localRules[count]
    seedInputValue.value = seedValues[count]
    syncDescendantsInputs()
    syncLocalRule(false)
    refresh()
  }

  function init3AndRefresh(): void {
    ;[2, 3, 4, 5].forEach((count) => {
      localRules[count] = buildLocalRuleFromTotalistic(totalisticCodes[count], count, neighborhood.value, depth.value)
    })
    ruleInputValue.value = localRules[stateCount.value]
    emissionInputValue.value = emissionRules[stateCount.value]
    refresh()
  }

  /** Reads a snapshot without mutating stores, so reactive consumers can use it too. */
  function captureRuleSnapshot(): RuleSnapshot {
    const totalisticRule = currentTotalisticRule()
    return {
      stateCount: stateCount.value,
      mode: mode.value,
      code: totalisticRule === undefined ? totalisticCodes[stateCount.value] : 0,
      ...(totalisticRule === undefined ? {} : { totalisticRule }),
      localRule: sanitizeStateString(ruleInputValue.value, activeConfig().localDigits, stateCount.value),
      neighborhood: neighborhood.value,
      depth: depth.value,
      emissionRule: sanitizeStateString(emissionInputValue.value, emissionDigits(stateCount.value), stateCount.value),
      collisionMode: collisionMode.value,
      collisionFixed: currentCollisionFixed(),
      init: init.value,
      seed: normalizeSeed(seedInputValue.value, W.value, stateCount.value),
      height: H.value,
      width: W.value,
      noise: noise.value,
      stochastic: currentStochasticOptions.value ? { ...(stochasticRule.value as StochasticRule) } : undefined,
    }
  }

  /**
   * Restores a snapshot produced by `captureRuleSnapshot`, applying only the
   * rule-defining fields (state count, mode, code/local rule). Current
   * settings (init, seed, height, width, noise) are left untouched so they
   * persist across rule changes.
   */
  function applyRuleSnapshot(snapshot: RuleSnapshot | null | undefined): void {
    if (!snapshot) {
      return
    }
    const nextStateCount = normalizeStateCount(snapshot.stateCount)
    if (nextStateCount !== stateCount.value) {
      storeCurrentRule()
      storeCurrentSeed()
    }
    ensureStateEntries(nextStateCount)
    stateCount.value = nextStateCount
    neighborhood.value = normalizeNeighborhood(snapshot.neighborhood)
    depth.value = normalizeDepth(snapshot.depth)
    totalisticCodes[nextStateCount] = snapshot.code || 0
    totalisticRules[nextStateCount] = snapshot.totalisticRule || ''
    if (totalisticRules[nextStateCount]) {
      fitTotalisticToShape()
    }
    // An empty rule is kept only when it was captured in its own mode; other
    // snapshots (share links, famous rules) leave it '' meaning "not given".
    const keepLocal = snapshot.localRule !== undefined && (snapshot.localRule !== '' || snapshot.mode === 'local')
    const keepEmission =
      snapshot.emissionRule !== undefined && (snapshot.emissionRule !== '' || snapshot.mode === 'descendants')
    localRules[nextStateCount] = keepLocal
      ? snapshot.localRule
      : buildLocalRuleFromTotalistic(
        totalisticCodes[nextStateCount],
        nextStateCount,
        neighborhood.value,
        depth.value,
        currentTotalisticRule()
      )
    localRuleDirty[nextStateCount] = true
    emissionRules[nextStateCount] = sanitizeEmissionRule(
      keepEmission ? snapshot.emissionRule ?? '' : defaultEmissionRule(nextStateCount),
      nextStateCount
    )
    collisionMode.value = snapshot.collisionMode || DEFAULT_COLLISION_MODE
    collisionFixed.value = clampCollisionFixed(snapshot.collisionFixed ?? DEFAULT_COLLISION_FIXED, nextStateCount)
    seedInputValue.value = seedValues[nextStateCount]
    ruleInputValue.value = localRules[nextStateCount]
    emissionInputValue.value = emissionRules[nextStateCount]
    mode.value =
      snapshot.mode === 'local' || snapshot.mode === 'descendants' ? snapshot.mode : 'totalistic'
    stochasticRule.value = snapshot.stochastic && snapshot.stochastic.options ? snapshot.stochastic : null
    refresh()
  }

  /**
   * Everything that defines the diagram, in the shape a share link carries
   * (see utils/caShareLink). Reads only, so it can back a watcher.
   */
  const shareState = computed<ShareLinkState>(() => {
    const states = stateCount.value
    const isLocal = mode.value === 'local'
    const isDescendants = mode.value === 'descendants'
    const totalisticRule = mode.value === 'totalistic' ? currentTotalisticRule() ?? '' : ''
    return {
      stateCount: states,
      mode: mode.value,
      neighborhood: neighborhood.value,
      depth: depth.value,
      code: mode.value === 'totalistic' && !totalisticRule ? totalisticCodes[states] ?? 0 : 0,
      totalisticRule,
      localRule: isLocal ? currentLocalRule() : '',
      stochastic: isLocal ? currentStochasticOptions.value : null,
      emissionRule: isDescendants ? currentEmissionRule() : '',
      collisionMode: collisionMode.value,
      collisionFixed: currentCollisionFixed(),
      energy: isDescendants && energyEnabled.value ? initialEnergy.value : null,
      init: init.value,
      seed: init.value === 'custom' ? normalizeSeed(seedInputValue.value, W.value, states) : '',
      width: W.value,
      height: H.value,
      noise: noise.value,
    }
  })

  /**
   * Applies a validated share-link state as if it had been entered by hand:
   * the view settings (init, seed, size, noise, energy) are set first, then the
   * rule goes through {@link applyRuleSnapshot}, which re-renders once.
   */
  function applyShareState(state: ShareLinkState): void {
    const states = normalizeStateCount(state.stateCount)
    ensureStateEntries(states)
    if (states !== stateCount.value) {
      // Save the previous state before the link changes the width used to trim its seed.
      storeCurrentRule()
      storeCurrentSeed()
      stateCount.value = states
    }
    init.value = state.init
    if (state.init === 'custom') {
      // applyRuleSnapshot copies seedValues[states] into the seed input.
      seedValues[states] = normalizeSeed(state.seed, state.width, states)
    }
    W.value = state.width
    H.value = state.height
    noise.value = state.noise
    if (state.mode === 'descendants') {
      energyEnabled.value = state.energy !== null
      if (state.energy !== null) {
        setInitialEnergy(state.energy)
      }
    }
    applyRuleSnapshot({
      stateCount: states,
      mode: state.mode,
      code: state.mode === 'totalistic' ? state.code : totalisticCodes[states] ?? 0,
      ...(state.mode === 'totalistic' && state.totalisticRule ? { totalisticRule: state.totalisticRule } : {}),
      localRule: state.mode === 'local' ? state.localRule : '',
      neighborhood: state.neighborhood,
      depth: state.depth,
      emissionRule: state.mode === 'descendants' ? state.emissionRule : emissionRules[states],
      collisionMode: state.collisionMode,
      collisionFixed: state.collisionFixed,
      init: state.init,
      seed: seedValues[states],
      height: state.height,
      width: state.width,
      noise: state.noise,
      stochastic: state.mode === 'local' && state.stochastic ? { rule: state.localRule, options: state.stochastic } : undefined,
    })
  }

  return {
    // constants re-exported for template use
    COL: palette,
    // dom ref
    canvasRef,
    // state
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
    stochasticOptions: currentStochasticOptions,
    // actions
    run,
    refresh,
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
    onSeedInput,
    applySeed,
    onRandomRule,
    onEmissionInput,
    setCollisionMode,
    setCollisionFixed,
    onCollisionFixedInput,
    setEnergyEnabled,
    onInitialEnergyInput,
    onLegendCellClick,
    initialize: init3AndRefresh,
    captureRuleSnapshot,
    applyRuleSnapshot,
    shareState,
    applyShareState,
    currentTotalisticRule,
    getRenderContext,
  }
}
