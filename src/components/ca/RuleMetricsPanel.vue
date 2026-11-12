<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useCa03Task } from '../../composables/useCa03Task'
import type { Ca03RuleApi } from '../../composables/useCa03Rule'
import type { RelatedEntry } from '../../utils/ca03/tasks'
import Ca03Fact from './Ca03Fact.vue'

const props = defineProps<{ api: Ca03RuleApi }>()
const { blocked, rule, lastRow, caveat, canUndo, lastChange, changedBy, label } = props.api

const collapsed = ref(true)
const metrics = useCa03Task<'metrics'>()
const related = useCa03Task<'related'>()

watch(
  () => (collapsed.value || !rule.value || !lastRow.value ? null : [rule.value, lastRow.value] as const),
  (input) => {
    metrics.clear()
    if (input) metrics.schedule({ kind: 'metrics', rule: input[0], row: input[1] })
  },
)
watch(
  () => (collapsed.value ? null : rule.value),
  (value) => {
    related.clear()
    if (value) related.run({ kind: 'related', rule: value })
  },
)

const fixed = (value: number, digits = 3) => (Number.isFinite(value) ? value.toFixed(digits) : '—')

const m = computed(() => metrics.result.value)
const calculating = computed(() => !m.value && metrics.status.value === 'pending')
const damage = computed(() => {
  const d = m.value?.damage
  return d && 'status' in d ? d : null
})
const damageLimit = computed(() => {
  const d = m.value?.damage
  return d && 'tooLarge' in d ? d.tooLarge : ''
})
const DAMAGE_TEXT = {
  dies: 'dies out',
  bounded: 'stays one cell',
  spreading: 'spreads',
} as const

const relatedResult = computed(() => related.result.value)
const relatedList = computed<RelatedEntry[]>(() => {
  const r = relatedResult.value
  return r && 'entries' in r ? r.entries : []
})
const relatedLimit = computed(() => {
  const r = relatedResult.value
  return r && 'tooLarge' in r ? r.tooLarge : ''
})
const canonicalNote = computed(() => {
  const r = relatedResult.value
  return r && 'canonicalNote' in r ? r.canonicalNote : ''
})

function applyRelated(entry: RelatedEntry): void {
  const current = rule.value
  if (current) props.api.applyRule({ k: current.k, n: current.n, table: entry.table }, entry.label, 'metrics')
}
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">
      <button type="button" class="ca-panel-title--toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <span class="ca-panel-toggle-icon" aria-hidden="true">{{ collapsed ? '▶' : '▼' }}</span> Rule metrics
      </button>
    </h3>
    <div v-if="!collapsed" class="ca-control ca-control--wide">
      <div v-if="blocked" class="ca-meter">{{ blocked }}</div>
      <template v-else>
        <div class="ca-label">Numbers for {{ label }}. The entropy and divergence read the last row of the field.</div>
        <div v-if="caveat" class="ca-meter">{{ caveat }}</div>
        <div v-if="metrics.error.value" class="ca-meter ca-render-warn">{{ metrics.error.value }}</div>
        <!-- One live region that is always there; the visible line is only for the eye. -->
        <p class="sr-only" role="status">{{ calculating ? 'Calculating…' : '' }}</p>
        <div v-if="calculating" class="ca-meter" aria-hidden="true">Calculating…</div>
        <div v-if="m" class="ca03-facts">
          <Ca03Fact topic="lambda">
            <strong class="ca03-num">{{ fixed(m.lambda) }}</strong>
            <span class="ca-meter">{{ fixed(m.quiescent) }} of the templates give state 0</span>
          </Ca03Fact>
          <Ca03Fact topic="zParam">
            <strong class="ca03-num">{{ fixed(m.z.left) }} / {{ fixed(m.z.right) }}</strong>
            <span class="ca-meter">Z_left / Z_right; Z is the larger</span>
          </Ca03Fact>
          <Ca03Fact topic="entropy">
            <strong class="ca03-num">{{ fixed(m.entropy) }}</strong>
            <span class="ca-meter">of {{ fixed(m.entropyMax) }} bits, {{ m.width }} cells</span>
            <span v-if="m.block" class="ca-meter">blocks of {{ m.block.L }}: {{ fixed(m.block.value) }} bits per cell</span>
          </Ca03Fact>
          <Ca03Fact topic="divergence">
            <template v-if="damage">
              <span class="ca-count-chip" :class="damage.status === 'spreading' ? 'ca-sub-miss' : 'ca-sub-ok'">{{ DAMAGE_TEXT[damage.status] }}</span>
              <span class="ca-meter">
                after {{ damage.steps }} steps: {{ damage.final }} cells differ, at most {{ damage.max }}<template v-if="Number.isFinite(damage.lyapunov)">, growth {{ fixed(damage.lyapunov) }} per step</template>
              </span>
            </template>
            <span v-else class="ca-meter">{{ damageLimit }}</span>
          </Ca03Fact>
        </div>
        <Ca03Fact topic="equivClass">
          <div v-if="relatedList.length" class="ca-inline ca03-wrap">
            <button
              v-for="entry in relatedList"
              :key="entry.relation"
              type="button"
              :disabled="entry.same"
              :title="entry.same ? 'this is the current rule' : `apply ${entry.label}`"
              @click="applyRelated(entry)"
            >
              {{ entry.relation }}: {{ entry.label }}<template v-if="entry.same"> (this rule)</template>
            </button>
          </div>
          <span v-if="relatedLimit" class="ca-meter">{{ relatedLimit }}</span>
          <span v-if="related.error.value" class="ca-meter ca-render-warn">{{ related.error.value }}</span>
          <span v-if="canonicalNote" class="ca-meter">{{ canonicalNote }}</span>
        </Ca03Fact>
        <div v-if="changedBy === 'metrics'" class="ca-inline">
          <button v-if="canUndo" type="button" class="ca-link-btn" @click="api.undo()">↩ back to the previous rule</button>
          <span class="ca-meter">{{ lastChange }}</span>
        </div>
      </template>
    </div>
  </div>
</template>
