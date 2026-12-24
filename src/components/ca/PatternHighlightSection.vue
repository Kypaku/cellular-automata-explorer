<script setup lang="ts">
import { computed, ref } from 'vue'
import { CUSTOM_ANY, stateColor } from '../../constants/ca'
import { countPatterns } from '../../utils/caAnalysis'
import { stateChar } from '../../utils/caMath'
import type { usePatternHighlight } from '../../composables/usePatternHighlight'
import type { HighlightPattern } from '../../types/ca'

const props = defineProps<{
  grid: Uint8Array[]
  states: number
  colors: string[]
  api: ReturnType<typeof usePatternHighlight>
}>()

const { patterns, visible, counts, addPattern, removePattern, clearPatterns } = props.api

const MAX_SIDE = 16
// A chaotic diagram holds thousands of distinct patterns; the list shows the most frequent ones.
const LIST_CAP = 120

interface FoundPattern {
  width: number
  height: number
  cells: number[]
  count: number
  preview: string
}

const patternWidth = ref(4)
const patternHeight = ref(4)
const found = ref<FoundPattern[]>([])
const foundTotal = ref(0)
const searched = ref(false)

const hasGrid = computed(() => props.grid.length > 0)

function clampSide(value: number): number {
  const num = Math.floor(Number(value))
  return Number.isFinite(num) && num >= 1 ? Math.min(MAX_SIDE, num) : 1
}

function clampSize(): { width: number; height: number } {
  patternWidth.value = clampSide(patternWidth.value)
  patternHeight.value = clampSide(patternHeight.value)
  return { width: patternWidth.value, height: patternHeight.value }
}

function makePreview(cells: number[], width: number, height: number): string {
  const scale = 8
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return ''
  }
  cells.forEach((state, i) => {
    ctx.fillStyle = props.colors[state] ?? stateColor(state)
    ctx.fillRect((i % width) * scale, Math.floor(i / width) * scale, scale, scale)
  })
  return canvas.toDataURL()
}

function findPatterns(): void {
  const { width, height } = clampSize()
  const { total, patterns: list } = countPatterns(props.grid, width, height, LIST_CAP)
  foundTotal.value = total
  found.value = list.map(({ cells, count }) => ({
    width,
    height,
    cells,
    count,
    preview: makePreview(cells, width, height),
  }))
  searched.value = true
}

function hideFound(): void {
  found.value = []
  searched.value = false
}

function drawPattern(): void {
  const { width, height } = clampSize()
  addPattern(width, height, new Array<number>(width * height).fill(CUSTOM_ANY))
}

function chosen(entry: FoundPattern): HighlightPattern | undefined {
  return patterns.value.find(
    (pattern) =>
      pattern.width === entry.width &&
      pattern.height === entry.height &&
      pattern.cells.every((cell, i) => cell === entry.cells[i])
  )
}

/** Found patterns with the highlight colour they have now, if any. */
const foundItems = computed(() => found.value.map((entry) => ({ entry, color: chosen(entry)?.color })))

function toggleFound(entry: FoundPattern): void {
  const existing = chosen(entry)
  if (existing) {
    removePattern(existing.id)
  } else {
    addPattern(entry.width, entry.height, entry.cells)
  }
}

/** Steps a cell through any → 0 → 1 → … → any (or back). */
function cycleCell(pattern: HighlightPattern, index: number, step: 1 | -1): void {
  const length = props.states + 1
  const position = Math.min(pattern.cells[index] + 1, length - 1)
  pattern.cells[index] = ((position + step + length) % length) - 1
}

function cellTitle(cell: number): string {
  return cell === CUSTOM_ANY ? 'any state' : `state ${cell}`
}
</script>

<template>
  <h4 class="ca-panel-subtitle">Highlight patterns</h4>
  <div class="ca-control ca-control--wide">
    <label class="ca-label">
      Colors every place where a chosen W×H pattern occurs on the diagram above. Pick
      patterns from the list of those found on the diagram, or draw your own.
    </label>

    <div class="ca-inline">
      <label class="ca-field">
        <span class="ca-field-cap">width W</span>
        <input class="ca-number" type="number" min="1" :max="MAX_SIDE" step="1" v-model.number="patternWidth" />
      </label>
      <label class="ca-field">
        <span class="ca-field-cap">height H</span>
        <input class="ca-number" type="number" min="1" :max="MAX_SIDE" step="1" v-model.number="patternHeight" />
      </label>
      <button type="button" :disabled="!hasGrid" @click="findPatterns">find patterns</button>
      <button type="button" @click="drawPattern">＋ draw a pattern</button>
      <button v-if="searched" type="button" @click="hideFound">✕ hide list</button>
    </div>

    <template v-if="searched">
      <div class="ca-meter">
        distinct patterns: {{ foundTotal }}<template v-if="foundTotal > found.length">,
        the {{ found.length }} most frequent are shown</template>.
        Click a pattern to highlight it, click again to remove it.
      </div>
      <div class="ca-pattern-legend">
        <button
          v-for="({ entry, color }, i) in foundItems"
          :key="i"
          type="button"
          class="ca-pattern-item ca-pattern-pick"
          :class="{ 'ca-pattern-pick--on': color }"
          :style="{ '--ca-pick-color': color }"
          :aria-pressed="color !== undefined"
          :aria-label="`pattern #${i + 1}, ${entry.count} places`"
          @click="toggleFound(entry)"
        >
          <img class="ca-pattern-thumb" :src="entry.preview" alt="" />
          <span class="ca-pattern-count">×{{ entry.count }}</span>
        </button>
      </div>
    </template>

    <template v-if="patterns.length > 0">
      <div class="ca-inline">
        <label class="ca-label">
          <input v-model="visible" type="checkbox" /> show on the diagram
        </label>
        <button type="button" class="ca-cs-mini" @click="clearPatterns">remove all</button>
      </div>
      <div class="ca-meter">
        Click a cell to change its state (∗ = any), right-click steps back. Where patterns overlap, the
        earlier one in this list gives the color.
      </div>
      <div class="ca-cs-patterns">
        <div v-for="(pattern, i) in patterns" :key="pattern.id" class="ca-cs-pattern">
          <div class="ca-cs-pattern-head">
            <input
              v-model="pattern.color"
              type="color"
              class="ca-highlight-color"
              :aria-label="`Highlight color of pattern ${i + 1}`"
            />
            <span class="ca-pattern-count">×{{ counts[i] ?? 0 }}</span>
            <button type="button" class="ca-cs-mini" :aria-label="`Remove pattern ${i + 1}`" @click="removePattern(pattern.id)">✕</button>
          </div>
          <div class="ca-cs-grid" :style="{ gridTemplateColumns: `repeat(${pattern.width}, 20px)` }">
            <button
              v-for="(cell, ci) in pattern.cells"
              :key="ci"
              type="button"
              class="ca-cs-cell"
              :class="{ 'ca-cs-cell--any': cell === CUSTOM_ANY }"
              :style="cell === CUSTOM_ANY ? {} : { backgroundColor: stateColor(cell) }"
              :title="cellTitle(cell)"
              @click="cycleCell(pattern, ci, 1)"
              @contextmenu.prevent="cycleCell(pattern, ci, -1)"
            >{{ cell === CUSTOM_ANY ? '∗' : stateChar(cell) }}</button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
