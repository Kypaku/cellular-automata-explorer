<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { FAMOUS_RULES } from '../../constants/famousRules'
import { statePalette } from '../../constants/ca'
import { evolveRows } from '../../utils/analysis/evolve'
import { famousRuleParts, isCurrentFamousRule } from '../../utils/famousRules'
import type { FamousRule, RuleMode, WolframClass } from '../../types/ca'

const props = defineProps<{
  mode: RuleMode
  stateCount: number
  neighborhood: number
  depth: number
  codeValue: number
}>()

const emit = defineEmits<{
  (event: 'apply', rule: FamousRule): void
}>()

// Preview geometry: a small space-time diagram, one canvas pixel per cell
// (CSS scales it up with pixelated rendering).
const PREVIEW_WIDTH = 121
const PREVIEW_HEIGHT = 60

const CLASS_NAMES: Record<WolframClass, string> = {
  1: 'uniform',
  2: 'periodic',
  3: 'chaotic',
  4: 'complex',
}

type ClassFilter = 'all' | WolframClass
const classFilter = ref<ClassFilter>('all')
const classFilters: ClassFilter[] = ['all', 1, 2, 3, 4]

const visibleRules = computed(() =>
  classFilter.value === 'all' ? FAMOUS_RULES : FAMOUS_RULES.filter((rule) => rule.wolframClass === classFilter.value)
)

function isActive(rule: FamousRule): boolean {
  return isCurrentFamousRule(rule, props)
}

// Previews are computed lazily: one per animation frame, only once the panel
// is shown, and cached as ImageData so filtering never recomputes them.
const canvases = new Map<string, HTMLCanvasElement>()
const images = new Map<string, ImageData>()
let frame = 0

function setCanvas(id: string, el: unknown): void {
  if (el instanceof HTMLCanvasElement) {
    canvases.set(id, el)
  } else {
    canvases.delete(id)
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function buildImage(rule: FamousRule): ImageData {
  const { rows } = evolveRows(famousRuleParts(rule), {
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
    init: rule.previewInit,
  })
  const colors = statePalette(rule.stateCount).map(hexToRgb)
  const image = new ImageData(PREVIEW_WIDTH, PREVIEW_HEIGHT)
  rows.forEach((row, y) => {
    for (let x = 0; x < PREVIEW_WIDTH; x++) {
      const [r, g, b] = colors[row[x]] || colors[0]
      const offset = (y * PREVIEW_WIDTH + x) * 4
      image.data[offset] = r
      image.data[offset + 1] = g
      image.data[offset + 2] = b
      image.data[offset + 3] = 255
    }
  })
  return image
}

function paint(rule: FamousRule): void {
  const canvas = canvases.get(rule.id)
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) {
    return
  }
  let image = images.get(rule.id)
  if (!image) {
    image = buildImage(rule)
    images.set(rule.id, image)
  }
  ctx.putImageData(image, 0, 0)
}

function paintVisible(): void {
  cancelAnimationFrame(frame)
  const queue = visibleRules.value.slice()
  const next = (): void => {
    const rule = queue.shift()
    if (!rule) {
      return
    }
    paint(rule)
    frame = requestAnimationFrame(next)
  }
  frame = requestAnimationFrame(next)
}

onMounted(paintVisible)
watch(visibleRules, () => nextTick(paintVisible))
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div class="ca-analysis">
    <h3 class="ca-panel-title">Famous rules</h3>
    <div class="ca-label">
      Well-known rules with Wolfram's behaviour class (1 uniform, 2 periodic, 3 chaotic,
      4 complex). Click a card to make it the current rule; the initial conditions stay as
      they are. Previews start from the row shown under each picture.
    </div>

    <div class="ca-inline ca-famous-filter">
      <div class="ca-seg" role="group" aria-label="Filter by Wolfram class">
        <button
          v-for="value in classFilters"
          :key="value"
          type="button"
          :class="{ on: classFilter === value }"
          :aria-pressed="classFilter === value"
          @click="classFilter = value"
        >{{ value === 'all' ? 'all' : `class ${value}` }}</button>
      </div>
    </div>

    <div class="ca-famous-grid">
      <button
        v-for="rule in visibleRules"
        :key="rule.id"
        type="button"
        class="ca-famous-card"
        :class="{ 'ca-famous-card--active': isActive(rule) }"
        :aria-pressed="isActive(rule)"
        :data-rule-id="rule.id"
        :title="`Use ${rule.name} as the current rule`"
        @click="emit('apply', rule)"
      >
        <canvas
          :ref="(el) => setCanvas(rule.id, el)"
          class="ca-famous-preview"
          :width="PREVIEW_WIDTH"
          :height="PREVIEW_HEIGHT"
          role="img"
          :aria-label="`${rule.name} preview from a ${rule.previewInit === 'single' ? 'single cell' : 'random row'}`"
        ></canvas>
        <span class="ca-famous-head">
          <span class="ca-famous-name">{{ rule.name }}</span>
          <span class="ca-famous-class" :title="`Wolfram class ${rule.wolframClass}: ${CLASS_NAMES[rule.wolframClass]}`">
            class {{ rule.wolframClass }} · {{ CLASS_NAMES[rule.wolframClass] }}
          </span>
        </span>
        <span class="ca-famous-note">{{ rule.note }}</span>
        <span class="ca-famous-meta">
          {{ rule.stateCount }} states · {{ rule.mode === 'local' ? 'by templates' : 'totalistic' }} ·
          from {{ rule.previewInit === 'single' ? 'one cell' : 'a random row' }}
        </span>
      </button>
    </div>
  </div>
</template>
