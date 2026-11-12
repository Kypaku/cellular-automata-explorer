<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useCa03Task } from '../../composables/useCa03Task'
import type { Ca03RuleApi } from '../../composables/useCa03Rule'
import { formatRingState, ringStateToRow, toSVG } from '../../utils/ca03/basinLayout'
import { stepIndex } from '../../utils/ca03/basins'
import { exportRowDigits } from '../../utils/ca03/exchange'
import { LIMITS } from '../../utils/ca03/tasks'
import { downloadText } from '../../utils/ca03/download'
import BasinFieldView from './BasinFieldView.vue'
import Ca03Fact from './Ca03Fact.vue'

const props = defineProps<{ api: Ca03RuleApi }>()
const { blocked, rule, label } = props.api

const MAX_BASINS = 16
const DEFAULT_LENGTH = 8

const collapsed = ref(true)
const chosenLength = ref<number | null>(null)
const selected = ref<number | null>(null)
const task = useCa03Task<'basins'>()
const lengthId = useId()
const aboutId = useId()

const k = computed(() => rule.value?.k ?? 2)
const maxLength = computed(() => Math.floor(Math.log(LIMITS.basinStates) / Math.log(k.value) + 1e-9))
const graphLength = computed(() => Math.floor(Math.log(LIMITS.basinGraph) / Math.log(k.value) + 1e-9))
// A rule with many states starts on a ring that can still be drawn.
const ringLength = computed(() =>
  Math.max(1, Math.min(chosenLength.value ?? Math.min(DEFAULT_LENGTH, graphLength.value), maxLength.value)))

watch(
  () => (collapsed.value || !rule.value ? null : [rule.value, ringLength.value] as const),
  (input) => {
    selected.value = null
    task.clear()
    if (input) task.schedule({ kind: 'basins', rule: input[0], L: input[1], maxBasins: MAX_BASINS })
  },
)

const view = computed(() => {
  const r = task.result.value
  return r && 'rows' in r ? r : null
})
const limit = computed(() => {
  const r = task.result.value
  return r && 'tooLarge' in r ? r.tooLarge : ''
})
const calculating = computed(() => !view.value && task.status.value === 'pending')
const hiddenBasins = computed(() => (view.value ? Math.max(0, view.value.basinCount - view.value.rows.length) : 0))

const format = (id: number) => formatRingState(id, k.value, view.value?.L ?? ringLength.value)

const selectedText = computed(() => (selected.value === null ? '' : format(selected.value)))
const selectedNext = computed(() => {
  if (selected.value === null || !rule.value || !view.value) return ''
  return format(stepIndex(rule.value, view.value.L, selected.value))
})

function setLength(event: Event): void {
  const value = parseInt((event.target as HTMLInputElement).value, 10)
  if (!Number.isNaN(value)) chosenLength.value = Math.max(1, Math.min(value, maxLength.value))
}

function useSelected(): void {
  if (selected.value === null || !view.value) return
  props.api.applySeed(exportRowDigits(ringStateToRow(selected.value, k.value, view.value.L)))
}

function downloadSvg(): void {
  if (!view.value?.layouts) return
  downloadText(toSVG(view.value.layouts, { label: format }), `basins-${label.value.replace(/\W+/g, '_')}-L${view.value.L}.svg`, 'image/svg+xml')
}
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">
      <button type="button" class="ca-panel-title--toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <span class="ca-panel-toggle-icon" aria-hidden="true">{{ collapsed ? '▶' : '▼' }}</span> Basins
      </button>
    </h3>
    <div v-if="!collapsed" class="ca-control ca-control--wide">
      <div v-if="blocked" class="ca-meter">{{ blocked }}</div>
      <template v-else>
        <div :id="aboutId" class="ca-label">Where every state of a small ring ends up under {{ label }}.</div>
        <div class="ca-inline ca03-wrap">
          <label class="ca-field-cap" :for="lengthId">ring length</label>
          <input
            :id="lengthId"
            :aria-describedby="aboutId"
            class="ca-number ca-number--sm"
            type="number"
            min="1"
            :max="maxLength"
            step="1"
            aria-label="ring length"
            :value="ringLength"
            @change="setLength"
          />
          <span class="ca-meter">up to {{ maxLength }} for the table, {{ graphLength }} for the picture</span>
        </div>
        <div v-if="limit" class="ca-meter">{{ limit }}</div>
        <div v-if="task.error.value" class="ca-meter ca-render-warn">{{ task.error.value }}</div>
        <!-- One live region that is always there; the visible line is only for the eye. -->
        <p class="sr-only" role="status">{{ calculating ? 'Calculating…' : '' }}</p>
        <div v-if="calculating" class="ca-meter" aria-hidden="true">Calculating…</div>
        <template v-if="view">
          <Ca03Fact topic="basins">
            <span class="ca-meter">
              {{ view.states }} states, {{ view.basinCount }} basin(s), longest way to a cycle {{ view.maxTransient }}
              steps; {{ (view.gardenFraction * 100).toFixed(1) }}% of the states have no predecessor.
            </span>
            <div class="ca03-table-wrap">
              <table class="ca03-table">
                <thead>
                  <tr><th>#</th><th>cycle length</th><th>states</th><th>max way in</th><th>no predecessor</th><th>state on the cycle</th></tr>
                </thead>
                <tbody>
                  <tr v-for="(b, i) in view.rows" :key="b.cycleHead">
                    <td>{{ i + 1 }}</td>
                    <td>{{ b.cycleLen }}</td>
                    <td>{{ b.size }}</td>
                    <td>{{ b.maxTransient }}</td>
                    <td>{{ b.gardenCount }}</td>
                    <td><code class="ca03-state">{{ format(b.cycleHead) }}</code></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <span v-if="hiddenBasins" class="ca-meter">The {{ MAX_BASINS }} largest of {{ view.basinCount }} are shown.</span>
          </Ca03Fact>
          <Ca03Fact topic="basinField">
            <template v-if="view.layouts">
              <BasinFieldView :layouts="view.layouts" :format-state="format" :selected="selected" @select="selected = $event" />
              <div class="ca-inline ca03-wrap">
                <button type="button" @click="downloadSvg">download SVG</button>
                <template v-if="selected !== null">
                  <code class="ca03-state">{{ selectedText }}</code>
                  <span class="ca-meter">→</span>
                  <code class="ca03-state">{{ selectedNext }}</code>
                  <button type="button" class="ca-link-btn" title="make this state the seed of the field" @click="useSelected">use as seed</button>
                </template>
              </div>
            </template>
            <span v-else class="ca-meter">The picture stops at {{ LIMITS.basinGraph }} states; this ring has {{ view.states }}, so only the table is shown.</span>
          </Ca03Fact>
        </template>
      </template>
    </div>
  </div>
</template>
