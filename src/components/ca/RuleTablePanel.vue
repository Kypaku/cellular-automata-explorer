<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Ca03RuleApi } from '../../composables/useCa03Rule'
import { entryLabel, ruleTableView, type RuleTableEntry, type RuleTableView } from '../../utils/ca03/ruleTable'
import { partsFromSnapshot, stateChar } from '../../utils/caMath'
import Ca03Fact from './Ca03Fact.vue'

const props = defineProps<{
  api: Ca03RuleApi
  /** The palette of the diagram: colour of state s is `colors[s]`. */
  colors: string[]
  /** Templates whose output is drawn at random: neighborhood index → the state digits to pick from. */
  randomTemplates?: Record<string, string> | null
}>()

const emit = defineEmits<{
  /** Step the output of entry `index` (rule digit or neighbor sum) to the next or the previous state. */
  cycle: [index: number, direction: 1 | -1]
}>()

const collapsed = ref(true)

const HIDDEN: RuleTableView = { shown: false, reason: '' }
// Nothing is built while the panel is closed.
const view = computed<RuleTableView>(() => (collapsed.value ? HIDDEN : ruleTableView(partsFromSnapshot(props.api.snapshot()))))

const summary = computed(() => {
  const table = view.value
  if (!table.shown) return ''
  const count = table.entries.length
  return table.kind === 'local'
    ? `${count} neighborhoods of ${table.n} cells, the largest first. Click the cell under a neighborhood for its next state, Shift+click for the previous one.`
    : `${count} neighbor sums, the largest first; each picture is one example with that sum. Click the cell under it for its next state, Shift+click for the previous one.`
})

const hasRandom = computed(() => view.value.shown && view.value.kind === 'local' && !!props.randomTemplates)

function color(state: number): string {
  return props.colors[state] ?? props.colors[0]
}

function isRandom(entry: RuleTableEntry): boolean {
  return hasRandom.value && props.randomTemplates?.[String(entry.index)] !== undefined
}

function caption(entry: RuleTableEntry): string {
  const input = entry.sum === undefined ? entry.cells.map(stateChar).join('') : `S=${entry.sum}`
  return `${input}→${stateChar(entry.output)}`
}

function onClick(entry: RuleTableEntry, event: MouseEvent): void {
  emit('cycle', entry.index, event.shiftKey ? -1 : 1)
}
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">
      <button type="button" class="ca-panel-title--toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <span class="ca-panel-toggle-icon" aria-hidden="true">{{ collapsed ? '▶' : '▼' }}</span> Rule table
      </button>
    </h3>
    <div v-if="!collapsed" class="ca-control ca-control--wide">
      <div v-if="!view.shown" class="ca-meter">{{ view.reason }}</div>
      <template v-else>
        <Ca03Fact topic="ruleTable">
          <span class="ca-meter">{{ summary }}</span>
        </Ca03Fact>
        <ul class="ca03-rule-table" aria-label="rule table">
          <li v-for="entry in view.entries" :key="entry.index" class="ca03-rule-entry">
            <span class="ca03-rule-cells" aria-hidden="true">
              <span
                v-for="(cell, at) in entry.cells"
                :key="at"
                class="ca03-rule-cell"
                :style="{ background: color(cell) }"
              ></span>
            </span>
            <button
              type="button"
              class="ca-sq ca-sq--clickable ca03-rule-out"
              :class="{ 'ca03-rule-out--random': isRandom(entry) }"
              :style="{ background: color(entry.output) }"
              :aria-label="entryLabel(entry)"
              title="click for the next state, Shift+click for the previous one"
              @click="onClick(entry, $event)"
              @keydown.shift.enter.prevent="emit('cycle', entry.index, -1)"
            ></button>
            <span class="ca-cap" aria-hidden="true">{{ caption(entry) }}</span>
          </li>
        </ul>
        <div v-if="hasRandom" class="ca-meter">
          Templates with a random output (dashed) show their stored state; a click makes that template fixed again.
        </div>
      </template>
    </div>
  </div>
</template>
