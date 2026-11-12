<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useCa03Task } from '../../composables/useCa03Task'
import type { Ca03RuleApi } from '../../composables/useCa03Rule'
import {
  ENSEMBLE_DEFAULT_RUNS, ENSEMBLE_MAX_RUNS, ENSEMBLE_MAX_STEPS, ENSEMBLE_MAX_WIDTH, ensembleToCSV,
  type EnsembleParams,
} from '../../utils/ca03/ensemble'
import { downloadText } from '../../utils/ca03/download'
import Ca03Fact from './Ca03Fact.vue'
import EnsembleChart from './EnsembleChart.vue'

const props = defineProps<{ api: Ca03RuleApi }>()
const { blocked, rule, rows, caveat, label } = props.api

/** A full-size ensemble takes seconds, not the fraction of a second of the other panels. */
const TIMEOUT_MS = 30000
/** States drawn and listed; the CSV has them all. */
const MAX_SHOWN_STATES = 6

const collapsed = ref(true)
const runs = ref(ENSEMBLE_DEFAULT_RUNS)
// Width and steps follow the field until they are typed in.
const chosenWidth = ref<number | null>(null)
const chosenSteps = ref<number | null>(null)
const init = ref<EnsembleParams['init']>('uniform')
const density = ref(0.5)
const seedText = ref('1')
const task = useCa03Task<'ensemble'>(TIMEOUT_MS)

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const fieldWidth = computed(() => rows.value[0]?.length ?? props.api.snapshot().width ?? 1)
const width = computed(() => clamp(chosenWidth.value ?? fieldWidth.value, 1, ENSEMBLE_MAX_WIDTH))
const steps = computed(() => clamp(chosenSteps.value ?? rows.value.length - 1, 1, ENSEMBLE_MAX_STEPS))

function request(): EnsembleParams {
  const text = seedText.value.trim()
  return {
    runs: runs.value,
    width: width.value,
    steps: steps.value,
    // Digits are the seed itself; anything else is a word, hashed like the random seed of the export panel.
    seed: /^\d{1,10}$/.test(text) ? Number(text) : text,
    init: init.value,
    density: density.value,
  }
}

// A result belongs to the rule it was computed for: a new rule, or closing the panel,
// drops it together with whatever is still running. Nothing starts without the button.
watch(
  () => (collapsed.value ? null : rule.value),
  () => task.clear(),
)

function start(): void {
  if (rule.value) task.run({ kind: 'ensemble', rule: rule.value, params: request() })
}

function whole(event: Event, min: number, max: number): number | null {
  const value = parseInt((event.target as HTMLInputElement).value, 10)
  return Number.isNaN(value) ? null : clamp(value, min, max)
}
function setRuns(event: Event): void {
  runs.value = whole(event, 1, ENSEMBLE_MAX_RUNS) ?? runs.value
}
function setWidth(event: Event): void {
  chosenWidth.value = whole(event, 1, ENSEMBLE_MAX_WIDTH) ?? chosenWidth.value
}
function setSteps(event: Event): void {
  chosenSteps.value = whole(event, 1, ENSEMBLE_MAX_STEPS) ?? chosenSteps.value
}
function setDensity(event: Event): void {
  const value = parseFloat((event.target as HTMLInputElement).value)
  if (!Number.isNaN(value)) density.value = clamp(value, 0, 1)
}
function setSeed(event: Event): void {
  seedText.value = (event.target as HTMLInputElement).value
}

const running = computed(() => task.status.value === 'pending')
const view = computed(() => {
  const r = task.result.value
  return r && 'fractions' in r ? r : null
})
const limit = computed(() => {
  const r = task.result.value
  return r && 'tooLarge' in r ? r.tooLarge : ''
})

const fixed = (value: number, digits = 3) => (Number.isFinite(value) ? value.toFixed(digits) : '—')
const pm = (series: { mean: number[]; sd: number[] }, t: number, digits = 3) => `${fixed(series.mean[t], digits)} ± ${fixed(series.sd[t], digits)}`

const shareCurves = computed(() =>
  (view.value?.fractions ?? []).slice(0, MAX_SHOWN_STATES).map((series, s) => ({ label: `state ${s.toString(36)}`, series })))
const hiddenStates = computed(() => Math.max(0, (view.value?.k ?? 0) - MAX_SHOWN_STATES))
const entropyCurves = computed(() => (view.value ? [{ label: 'entropy, bits', series: view.value.entropy }] : []))
const damageCurves = computed(() => (view.value
  ? [{ label: 'cells that differ', series: view.value.hamming }, { label: 'width of the damage', series: view.value.span }]
  : []))
const damageKind = computed<'dies' | 'local' | 'spreads'>(() => {
  const v = view.value
  if (!v || v.hamming.mean[v.steps] === 0) return 'dies'
  return v.frontSpeed > 0.05 ? 'spreads' : 'local'
})
const DAMAGE_TEXT = { dies: 'dies out', local: 'stays local', spreads: 'spreads' } as const

function downloadCsv(): void {
  const v = view.value
  if (!v) return
  const name = `ensemble-${label.value.replace(/\W+/g, '_')}-N${v.runs}-w${v.width}-t${v.steps}-seed${v.seed}.csv`
  downloadText(ensembleToCSV(v), name, 'text/csv')
}
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">
      <button type="button" class="ca-panel-title--toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <span class="ca-panel-toggle-icon" aria-hidden="true">{{ collapsed ? '▶' : '▼' }}</span> Ensemble
      </button>
    </h3>
    <div v-if="!collapsed" class="ca-control ca-control--wide">
      <div v-if="blocked" class="ca-meter">{{ blocked }}</div>
      <template v-else>
        <label class="ca-label">Averages over many random rows under {{ label }}, instead of the one run on the field.</label>
        <div v-if="caveat" class="ca-meter">The ensemble follows the rule table alone: noise and random outputs are not applied.</div>
        <Ca03Fact topic="ensemble">
          <div class="ca-inline ca03-wrap">
            <span class="ca-field-cap">runs</span>
            <input class="ca-number ca-number--sm" type="number" min="1" :max="ENSEMBLE_MAX_RUNS" step="1" aria-label="ensemble runs" :value="runs" @change="setRuns" />
            <span class="ca-field-cap">width</span>
            <input class="ca-number ca-number--sm" type="number" min="1" :max="ENSEMBLE_MAX_WIDTH" step="1" aria-label="ensemble width" :value="width" @change="setWidth" />
            <span class="ca-field-cap">steps</span>
            <input class="ca-number ca-number--sm" type="number" min="1" :max="ENSEMBLE_MAX_STEPS" step="1" aria-label="ensemble steps" :value="steps" @change="setSteps" />
          </div>
          <div class="ca-inline ca03-wrap">
            <span class="ca-field-cap">start</span>
            <span class="ca-seg ca03-seg-wrap" role="group" aria-label="ensemble starting rows">
              <button type="button" :class="{ on: init === 'uniform' }" :aria-pressed="init === 'uniform'" @click="init = 'uniform'">all states equally likely</button>
              <button type="button" :class="{ on: init === 'density' }" :aria-pressed="init === 'density'" @click="init = 'density'">non-zero with probability p</button>
            </span>
            <template v-if="init === 'density'">
              <span class="ca-field-cap">p</span>
              <input class="ca-number ca-number--sm" type="number" min="0" max="1" step="0.05" aria-label="ensemble density" :value="density" @change="setDensity" />
            </template>
            <span class="ca03-keep">
              <span class="ca-field-cap">seed</span>
              <input class="ca-input ca03-seed-word" type="text" spellcheck="false" autocomplete="off" aria-label="ensemble seed" :value="seedText" @input="setSeed" />
            </span>
          </div>
          <div class="ca-inline ca03-wrap">
            <button type="button" :disabled="!rule" @click="start">{{ view ? 'run again' : 'run ensemble' }}</button>
            <button v-if="running" type="button" class="ca-link-btn" @click="task.cancel()">cancel</button>
            <span v-if="running" class="ca-meter" role="status">Calculating…</span>
          </div>
        </Ca03Fact>
        <div v-if="limit" class="ca-meter" role="alert">{{ limit }}</div>
        <div v-if="task.error.value" class="ca-meter ca-render-warn" role="alert">{{ task.error.value }}</div>
        <template v-if="view">
          <div class="ca-meter">
            {{ view.runs }} runs of {{ view.steps }} steps on {{ view.width }} cells, seed {{ view.seed }};
            the numbers below are at step {{ view.steps }}, mean ± σ.
          </div>
          <div class="ca03-facts ca03-facts--charts">
            <Ca03Fact topic="ensembleShares">
              <EnsembleChart title="Share of each state by step" :curves="shareCurves" :y-max="1" />
              <span v-for="(curve, s) in shareCurves" :key="s" class="ca-meter">{{ curve.label }}: {{ pm(curve.series, view.steps) }}</span>
              <span v-if="hiddenStates" class="ca-meter">{{ hiddenStates }} more state(s) are in the CSV.</span>
            </Ca03Fact>
            <Ca03Fact topic="ensembleEntropy">
              <EnsembleChart title="Mean row entropy by step" :curves="entropyCurves" :y-max="Math.log2(view.k)" />
              <strong class="ca03-num">{{ pm(view.entropy, view.steps) }}</strong>
              <span class="ca-meter">of {{ fixed(Math.log2(view.k)) }} bits</span>
            </Ca03Fact>
            <Ca03Fact topic="ensembleDamage">
              <EnsembleChart title="Damage from one changed cell by step" :curves="damageCurves" :mark="view.fitTo" />
              <span class="ca-count-chip" :class="damageKind === 'spreads' ? 'ca-sub-miss' : 'ca-sub-ok'">{{ DAMAGE_TEXT[damageKind] }}</span>
              <span class="ca-meter">{{ pm(view.hamming, view.steps, 1) }} cells differ, damage {{ pm(view.span, view.steps, 1) }} cells wide</span>
              <span class="ca-meter">
                front speed {{ fixed(view.frontSpeed) }} cells per step (at most {{ view.n - 1 }}),
                log₂ slope {{ fixed(view.log2Slope) }} per step; fitted over steps 0–{{ view.fitTo }}
              </span>
            </Ca03Fact>
          </div>
          <div class="ca-inline ca03-wrap">
            <button type="button" @click="downloadCsv">download CSV</button>
            <span class="ca-meter">one line per step: mean and σ of every curve</span>
          </div>
        </template>
      </template>
    </div>
  </div>
</template>
