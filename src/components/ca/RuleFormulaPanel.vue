<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Ca03RuleApi } from '../../composables/useCa03Rule'
import { useCa03Task } from '../../composables/useCa03Task'
import { compileRule, ruleToFormula } from '../../utils/ca03/formula'
import { ruleLabel } from '../../utils/ca03/tasks'
import Ca03Fact from './Ca03Fact.vue'

const props = defineProps<{ api: Ca03RuleApi }>()
const { blocked, rule, canUndo, lastChange, changedBy } = props.api

/** Up to this table size the result is previewed while typing. */
const PREVIEW_TEMPLATES = 4096

const collapsed = ref(true)
const text = ref('')
const error = ref('')
// A long formula on a big table takes seconds: it is compiled in the 0.3 worker.
const task = useCa03Task<'formula'>()
const compiling = computed(() => task.status.value === 'pending')

const k = computed(() => rule.value?.k ?? 2)
const n = computed(() => rule.value?.n ?? 3)

const variables = computed(() => {
  const cells = n.value === 3 ? 'l, c, r' : Array.from({ length: n.value }, (_, i) => `s${i}`).join(', ')
  return `Cells: ${cells} (left to right). Also sum, count1, k, n. Functions: min, max, abs, mod, if; operators + - * / % & | ^ ! < > == ?:. The result is taken modulo k.`
})

const examples = computed(() => {
  if (k.value === 2 && n.value === 3) return ['l ^ (c | r)', '(c + r + c*r + l*c*r) % 2', 'l ^ r']
  return n.value === 3 ? ['(l + c + r) % k', 'max(l, r)', 'abs(l - r)'] : ['sum % k', 'max(s0, s1)', 'count1 == 2']
})

const canFromCurrent = computed(() => k.value === 2 && n.value === 3 && rule.value !== null)

const preview = computed(() => {
  const source = text.value.trim()
  if (!source || !rule.value || k.value ** n.value > PREVIEW_TEMPLATES) return ''
  try {
    return `gives ${ruleLabel(compileRule(source, k.value, n.value))}`
  } catch {
    return ''
  }
})

function onInput(event: Event): void {
  text.value = (event.target as HTMLInputElement).value
  error.value = ''
}

function setText(value: string): void {
  text.value = value
  error.value = ''
}

function fromCurrent(): void {
  if (rule.value) setText(ruleToFormula(rule.value))
}

function apply(): void {
  const source = text.value.trim()
  if (!source) {
    task.cancel()
    error.value = 'Type a formula first, for example l ^ (c | r).'
    return
  }
  error.value = ''
  task.run({ kind: 'formula', source, k: k.value, n: n.value })
}

watch(task.status, (status) => {
  if (status === 'failed') {
    error.value = task.error.value
    return
  }
  const compiled = task.result.value
  if (status !== 'done' || !compiled) return
  task.clear()
  props.api.applyRule(compiled, `the formula as ${ruleLabel(compiled)}`, 'formula')
})

// A formula compiled for another rule's k and n, or for a closed panel, is not applied.
watch(
  () => (collapsed.value ? null : rule.value),
  () => task.cancel(),
)
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">
      <button type="button" class="ca-panel-title--toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <span class="ca-panel-toggle-icon" aria-hidden="true">{{ collapsed ? '▶' : '▼' }}</span> Rule formula
      </button>
    </h3>
    <div v-if="!collapsed" class="ca-control ca-control--wide">
      <div v-if="blocked" class="ca-meter">{{ blocked }}</div>
      <template v-else>
        <Ca03Fact topic="formula">
          <span class="ca-meter">For {{ k }} states and {{ n }} cells. {{ variables }}</span>
        </Ca03Fact>
        <form class="ca03-formula" @submit.prevent="apply">
          <input
            class="ca-input"
            type="text"
            spellcheck="false"
            autocomplete="off"
            aria-label="formula"
            placeholder="l ^ (c | r)"
            :value="text"
            @input="onInput"
          />
          <button type="submit">apply</button>
        </form>
        <p class="sr-only" role="status">{{ compiling ? 'Compiling the formula…' : '' }}</p>
        <div v-if="error" class="ca-meter ca-render-warn" role="alert">{{ error }}</div>
        <div v-else-if="compiling" class="ca-meter" aria-hidden="true">Compiling the formula…</div>
        <div v-else-if="preview" class="ca-meter">{{ preview }}</div>
        <div class="ca-inline ca03-wrap">
          <span class="ca-field-cap">try</span>
          <button v-for="example in examples" :key="example" type="button" class="ca-link-btn" @click="setText(example)">{{ example }}</button>
          <button v-if="canFromCurrent" type="button" class="ca-link-btn" @click="fromCurrent">current rule</button>
        </div>
        <div v-if="changedBy === 'formula'" class="ca-inline">
          <button v-if="canUndo" type="button" class="ca-link-btn" @click="api.undo()">↩ back to the previous rule</button>
          <span class="ca-meter">{{ lastChange }}</span>
        </div>
      </template>
    </div>
  </div>
</template>
