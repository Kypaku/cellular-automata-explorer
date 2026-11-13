<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue'
import type { Ca03RuleApi } from '../../composables/useCa03Rule'
import { downloadText } from '../../utils/ca03/download'
import {
  exportEvolutionCSV, exportEvolutionJSON, exportRowDigits, exportRowRLE, exportRuleFile, exportRuleString, parseExchange, ruleName,
} from '../../utils/ca03/exchange'
import { randomRow } from '../../utils/ca03/seedExport'
import Ca03Fact from './Ca03Fact.vue'

const props = defineProps<{ api: Ca03RuleApi }>()
const { blocked, rule, rows, canUndo, lastChange, changedBy } = props.api

type Format = 'wnumber' | 'rule' | 'rle' | 'digits' | 'csv' | 'json'

const FORMATS: Array<{ id: Format; label: string }> = [
  { id: 'wnumber', label: 'W-number' },
  { id: 'rule', label: '.rule' },
  { id: 'rle', label: 'seed RLE' },
  { id: 'digits', label: 'seed digits' },
  { id: 'csv', label: 'field CSV' },
  { id: 'json', label: 'field JSON' },
]
/** A longer text is not put on screen; the download still has it all. */
const PREVIEW_CHARS = 200_000

const collapsed = ref(true)
const format = ref<Format>('wnumber')
const copyStatus = ref('')
const importText = ref('')
const importError = ref('')
const importNotes = ref<string[]>([])
const importAnnounce = computed(() =>
  [...importNotes.value, ...(changedBy.value === 'golly' && !importError.value ? [lastChange.value] : [])].join(' '))
const fileInput = ref<HTMLInputElement | null>(null)
const seedWord = ref('ca2026')
let importSerial = 0
onScopeDispose(() => { importSerial++ })

const snapshotK = computed(() => props.api.snapshot().stateCount)
const seedRow = computed<Uint8Array | null>(() => rows.value[0] ?? null)
const fieldWidth = computed(() => seedRow.value?.length ?? props.api.snapshot().width ?? 1)
const baseName = computed(() => (rule.value ? ruleName(rule.value) : 'ca2026'))

interface Output {
  text: string
  note: string
  filename: string
  type: string
}

const output = computed<Output | { unavailable: string }>(() => {
  const name = baseName.value
  try {
    if (format.value === 'wnumber' || format.value === 'rule') {
      if (!rule.value) return { unavailable: blocked.value }
      if (format.value === 'wnumber') {
        const made = exportRuleString(rule.value)
        return 'unavailable' in made ? made : { text: made.text, note: made.note, filename: `${name}.txt`, type: 'text/plain' }
      }
      const made = exportRuleFile(rule.value)
      return 'unavailable' in made ? made : { text: made.text, note: '', filename: made.filename, type: 'text/plain' }
    }
    if (!seedRow.value) return { unavailable: 'The field has no rows yet.' }
    if (format.value === 'rle') {
      const ruleText = rule.value ? exportRuleString(rule.value) : null
      const header = ruleText && 'text' in ruleText ? ruleText.text : undefined
      return { text: exportRowRLE(seedRow.value, snapshotK.value, header), note: 'The first row of the field.', filename: `${name}-seed.rle`, type: 'text/plain' }
    }
    if (format.value === 'digits') {
      return { text: exportRowDigits(seedRow.value), note: 'The first row of the field, as the seed field reads it.', filename: `${name}-seed.txt`, type: 'text/plain' }
    }
    if (format.value === 'csv') {
      return { text: exportEvolutionCSV(rows.value), note: `${rows.value.length} rows.`, filename: `${name}-field.csv`, type: 'text/csv' }
    }
    const snapshot = props.api.snapshot()
    const meta = {
      rule: name, stateCount: snapshot.stateCount, mode: snapshot.mode, neighborhood: snapshot.neighborhood, depth: snapshot.depth,
    }
    return { text: exportEvolutionJSON(rows.value, meta), note: `${rows.value.length} rows.`, filename: `${name}-field.json`, type: 'application/json' }
  } catch (reason) {
    return { unavailable: reason instanceof Error ? reason.message : String(reason) }
  }
})
const ready = computed<Output | null>(() => ('text' in output.value ? output.value : null))
const unavailable = computed(() => ('unavailable' in output.value ? output.value.unavailable : ''))
const shownText = computed(() => {
  const text = ready.value?.text ?? ''
  return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}\n… ${text.length - PREVIEW_CHARS} more characters in the file` : text
})
const helpTopic = computed(() => (format.value === 'csv' || format.value === 'json' ? 'exportCsv' : 'golly'))

function setFormat(id: Format): void {
  format.value = id
  copyStatus.value = ''
}

async function copy(): Promise<void> {
  if (!ready.value) return
  // Cleared first, so that a second copy changes the live region and is spoken again.
  copyStatus.value = ''
  try {
    await navigator.clipboard.writeText(ready.value.text)
    copyStatus.value = 'copied'
  } catch {
    copyStatus.value = 'the browser refused; select the text and copy it'
  }
}

function download(): void {
  if (ready.value) downloadText(ready.value.text, ready.value.filename, ready.value.type)
}

function onImportInput(event: Event): void {
  importSerial++
  importText.value = (event.target as HTMLTextAreaElement).value
  importError.value = ''
}

function runImport(): void {
  importSerial++
  importNotes.value = []
  const snapshot = props.api.snapshot()
  try {
    const result = parseExchange(importText.value, { stateCount: snapshot.stateCount, width: fieldWidth.value })
    importError.value = ''
    if (result.rule) props.api.applyRule(result.rule, result.ruleLabel ?? 'the imported rule', 'golly')
    if (result.seed !== undefined) props.api.applySeed(result.seed)
    const done = result.seed !== undefined && !result.rule ? ['The row became the seed.'] : []
    importNotes.value = [...done, ...result.notes]
  } catch (reason) {
    importError.value = reason instanceof Error ? reason.message : String(reason)
  }
}

async function onFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const serial = ++importSerial
  try {
    const text = await file.text()
    if (serial !== importSerial) return
    importText.value = text
    runImport()
  } catch (reason) {
    if (serial !== importSerial) return
    importError.value = reason instanceof Error ? reason.message : String(reason)
  }
}

function onSeedWord(event: Event): void {
  seedWord.value = (event.target as HTMLInputElement).value
}

function applyRandomSeed(): void {
  const row = randomRow({ length: fieldWidth.value, k: snapshotK.value, seed: seedWord.value })
  props.api.applySeed(exportRowDigits(row))
}
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">
      <button type="button" class="ca-panel-title--toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <span class="ca-panel-toggle-icon" aria-hidden="true">{{ collapsed ? '▶' : '▼' }}</span> Golly and export
      </button>
    </h3>
    <div v-if="!collapsed" class="ca-control ca-control--wide">
      <Ca03Fact :topic="helpTopic">
        <span class="ca-seg ca03-seg-wrap" role="group" aria-label="export format">
          <button
            v-for="item in FORMATS"
            :key="item.id"
            type="button"
            :class="{ on: format === item.id }"
            :aria-pressed="format === item.id"
            @click="setFormat(item.id)"
          >{{ item.label }}</button>
        </span>
      </Ca03Fact>
      <div v-if="unavailable" class="ca-meter">{{ unavailable }}</div>
      <template v-if="ready">
        <textarea class="ca-input ca03-textarea" readonly spellcheck="false" aria-label="export text" :value="shownText"></textarea>
        <div class="ca-inline ca03-wrap">
          <button type="button" @click="copy">copy</button>
          <button type="button" @click="download">download {{ ready.filename }}</button>
          <span class="ca-meter" role="status">{{ copyStatus }}</span>
        </div>
        <div v-if="ready.note" class="ca-meter">{{ ready.note }}</div>
      </template>

      <span class="ca-field-cap">import: a W-number, a .rule file, RLE, JSON or a row of digits</span>
      <textarea
        class="ca-input ca03-textarea"
        spellcheck="false"
        aria-label="import text"
        placeholder="W110"
        :value="importText"
        @input="onImportInput"
      ></textarea>
      <div class="ca-inline ca03-wrap">
        <button type="button" @click="runImport">import</button>
        <button type="button" @click="fileInput?.click()">from a file…</button>
        <input ref="fileInput" class="ca-cs-file" type="file" accept=".rule,.table,.rle,.txt,.json" aria-label="import file" @change="onFile" />
        <button v-if="canUndo && changedBy === 'golly'" type="button" class="ca-link-btn" @click="api.undo()">↩ back to the previous rule</button>
      </div>
      <div v-if="importError" class="ca-meter ca-render-warn" role="alert">{{ importError }}</div>
      <!-- One live region that is always there (errors go by role="alert"); the visible notes are only for the eye. -->
      <p class="sr-only" role="status">{{ importAnnounce }}</p>
      <div v-for="note in importNotes" :key="note" class="ca-meter" aria-hidden="true">{{ note }}</div>
      <div v-if="changedBy === 'golly' && !importError" class="ca-meter" aria-hidden="true">{{ lastChange }}</div>

      <Ca03Fact topic="seed">
        <div class="ca-inline ca03-wrap">
          <input class="ca-input ca03-seed-word" type="text" spellcheck="false" autocomplete="off" aria-label="random seed" :value="seedWord" @input="onSeedWord" />
          <button type="button" @click="applyRandomSeed">make the first row</button>
        </div>
      </Ca03Fact>
    </div>
  </div>
</template>
