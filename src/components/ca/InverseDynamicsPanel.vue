<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useCa03Task } from '../../composables/useCa03Task'
import type { Ca03RuleApi } from '../../composables/useCa03Rule'
import { exportRowDigits } from '../../utils/ca03/exchange'
import Ca03Fact from './Ca03Fact.vue'

const props = defineProps<{ api: Ca03RuleApi }>()
const { blocked, rule, rows, caveat, label } = props.api

const LIST_LIMIT = 8

const collapsed = ref(true)
/** Which row of the field is inverted; null follows the last one. */
const chosenRow = ref<number | null>(null)

const surjectivity = useCa03Task<'surjectivity'>()
const gardens = useCa03Task<'gardens'>(15000)
const count = useCa03Task<'preimageCount'>()
const list = useCa03Task<'preimageList'>()
const rowId = useId()
const aboutId = useId()

const lastIndex = computed(() => Math.max(0, rows.value.length - 1))
const rowIndex = computed(() => Math.min(chosenRow.value ?? lastIndex.value, lastIndex.value))
const row = computed<Uint8Array | null>(() => rows.value[rowIndex.value] ?? null)

const surj = computed(() => {
  const r = surjectivity.result.value
  return r && 'surjective' in r ? r : null
})
const surjLimit = computed(() => {
  const r = surjectivity.result.value
  return r && 'tooLarge' in r ? r.tooLarge : ''
})

// Each calculation starts only when the panel is open and restarts only on its own inputs.
watch(
  () => (collapsed.value ? null : rule.value),
  (value) => {
    surjectivity.clear()
    gardens.clear()
    if (value) surjectivity.run({ kind: 'surjectivity', rule: value })
  },
)
watch(surjectivity.status, (status) => {
  // Waits for surjectivity, because a surjective rule skips the orphan search.
  const value = rule.value
  if (collapsed.value || !value || (status !== 'done' && status !== 'failed')) return
  gardens.run({ kind: 'gardens', rule: value, surjective: surj.value ? surj.value.surjective : null })
})
watch(
  () => (collapsed.value || !rule.value || !row.value ? null : [rule.value, row.value] as const),
  (input) => {
    count.clear()
    list.clear()
    if (input) {
      count.schedule({ kind: 'preimageCount', rule: input[0], row: input[1] })
      list.schedule({ kind: 'preimageList', rule: input[0], row: input[1], limit: LIST_LIMIT })
    }
  },
)

const gardenResult = computed(() => {
  const r = gardens.result.value
  return r && 'garden' in r ? r : null
})
const gardenLimit = computed(() => {
  const r = gardens.result.value
  return r && 'tooLarge' in r ? r.tooLarge : ''
})
const countText = computed(() => {
  const r = count.result.value
  if (!r || 'tooLarge' in r) return ''
  return Number.isFinite(r.count) ? String(r.count) : 'more than 2^53'
})
// The three waiting lines below, for one live region: three regions would speak at once.
const calculating = computed(() =>
  (!surj.value && !surjLimit.value && !surjectivity.error.value)
  || (!gardenResult.value && !gardenLimit.value && !gardens.error.value)
  || (!countText.value && !countLimit.value && !count.error.value))
const countLimit = computed(() => {
  const r = count.result.value
  return r && 'tooLarge' in r ? r.tooLarge : ''
})
const preimages = computed<string[]>(() => {
  const r = list.result.value
  return r && 'rows' in r ? r.rows.map(exportRowDigits) : []
})
const fieldPrevious = computed(() => {
  const above = rows.value[rowIndex.value - 1]
  return above ? exportRowDigits(above) : ''
})
const countIsZero = computed(() => {
  const r = count.result.value
  return !!r && 'count' in r && r.count === 0
})

function setRow(event: Event): void {
  const value = parseInt((event.target as HTMLInputElement).value, 10)
  if (!Number.isNaN(value)) chosenRow.value = Math.max(0, Math.min(value, lastIndex.value))
}
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">
      <button type="button" class="ca-panel-title--toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <span class="ca-panel-toggle-icon" aria-hidden="true">{{ collapsed ? '▶' : '▼' }}</span> Inverse dynamics
      </button>
    </h3>
    <div v-if="!collapsed" class="ca-control ca-control--wide">
      <div v-if="blocked" class="ca-meter">{{ blocked }}</div>
      <template v-else>
        <div :id="aboutId" class="ca-label">What can come before a row under {{ label }}: going backwards on the ring.</div>
        <!-- One live region that is always there; the visible waiting lines are only for the eye. -->
        <p class="sr-only" role="status">{{ calculating ? 'Calculating…' : '' }}</p>
        <div v-if="caveat" class="ca-meter">{{ caveat }}</div>
        <div class="ca03-facts">
          <Ca03Fact topic="surjective">
            <template v-if="surj">
              <span class="ca-count-chip" :class="surj.surjective ? 'ca-sub-ok' : 'ca-sub-miss'">{{ surj.surjective ? 'surjective' : 'not surjective' }}</span>
            </template>
            <span v-else-if="surjLimit" class="ca-meter">{{ surjLimit }}</span>
            <span v-else-if="surjectivity.error.value" class="ca-meter ca-render-warn">{{ surjectivity.error.value }}</span>
            <span v-else class="ca-meter" aria-hidden="true">Calculating…</span>
          </Ca03Fact>
          <Ca03Fact topic="injective">
            <span v-if="surj" class="ca-count-chip" :class="surj.injective ? 'ca-sub-ok' : 'ca-sub-miss'">{{ surj.injective ? 'reversible' : 'not reversible' }}</span>
            <span v-else class="ca-meter">—</span>
          </Ca03Fact>
          <Ca03Fact topic="gardenRing">
            <template v-if="gardenResult">
              <template v-if="gardenResult.garden.word">
                <code class="ca03-state">{{ gardenResult.garden.word }}</code>
                <span class="ca-meter">no predecessor on a ring of {{ gardenResult.garden.word.length }}</span>
              </template>
              <span v-else-if="gardenResult.garden.tooSmall" class="ca-meter">{{ gardenResult.garden.tooSmall }}</span>
              <span v-else class="ca-meter">none up to length {{ gardenResult.garden.searchedTo }}</span>
            </template>
            <span v-else-if="gardenLimit" class="ca-meter">{{ gardenLimit }}</span>
            <span v-else-if="gardens.error.value" class="ca-meter ca-render-warn">{{ gardens.error.value }}</span>
            <span v-else class="ca-meter" aria-hidden="true">Searching…</span>
          </Ca03Fact>
          <Ca03Fact topic="orphan">
            <template v-if="gardenResult">
              <span v-if="!gardenResult.orphan" class="ca-meter">none: the rule is surjective</span>
              <code v-else-if="gardenResult.orphan.word" class="ca03-state">{{ gardenResult.orphan.word }}</code>
              <span v-else-if="gardenResult.orphan.tooSmall" class="ca-meter">{{ gardenResult.orphan.tooSmall }}</span>
              <span v-else class="ca-meter">none up to length {{ gardenResult.orphan.searchedTo }}</span>
            </template>
            <span v-else class="ca-meter">—</span>
          </Ca03Fact>
        </div>

        <Ca03Fact topic="preimages">
          <div class="ca-inline ca03-wrap">
            <label class="ca-field-cap" :for="rowId">row of the field</label>
            <input
              :id="rowId"
              :aria-describedby="aboutId"
              class="ca-number ca-number--sm"
              type="number"
              min="0"
              :max="lastIndex"
              step="1"
              aria-label="row of the field"
              :value="rowIndex"
              @change="setRow"
            />
            <button type="button" @click="chosenRow = 0">first</button>
            <button type="button" @click="chosenRow = null">last</button>
          </div>
          <div class="ca-inline ca03-wrap">
            <template v-if="countText">
              <strong class="ca03-num">{{ countText }}</strong>
              <span class="ca-meter">{{ countIsZero ? 'this row can only be a starting row on this ring' : `preimage(s) on a ring of ${row ? row.length : 0} cells` }}</span>
            </template>
            <span v-else-if="countLimit" class="ca-meter">{{ countLimit }}</span>
            <span v-else-if="count.error.value" class="ca-meter ca-render-warn">{{ count.error.value }}</span>
            <span v-else class="ca-meter" aria-hidden="true">Counting…</span>
          </div>
          <span v-if="list.error.value" class="ca-meter ca-render-warn">{{ list.error.value }}</span>
          <ol v-if="preimages.length" class="ca03-preimages">
            <li v-for="(text, i) in preimages" :key="i">
              <button type="button" class="ca-link-btn" title="make this row the seed of the field" @click="api.applySeed(text)">use as seed</button>
              <span v-if="text === fieldPrevious" class="ca-meter">(the row above on the field)</span>
              <code class="ca03-state ca03-state--row">{{ text }}</code>
            </li>
          </ol>
        </Ca03Fact>
      </template>
    </div>
  </div>
</template>
