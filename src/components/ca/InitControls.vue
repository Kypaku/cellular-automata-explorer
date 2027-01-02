<script setup lang="ts">
import { computed, ref } from 'vue'
import { sanitizeStateString } from '../../utils/caMath'
import { appendPattern, fillWithPattern } from '../../utils/caSeedPattern'

const props = defineProps<{
  init: string
  seedLabelText: string
  seedInputValue: string
  seedStatusText: string
  seedPlaceholder: string
  /** "Draw the initial row on the diagram" mode is on. */
  drawMode: boolean
  /** The state a stroke puts into the cells. */
  drawState: number
  /** State colours (index = state value); one swatch per state. */
  colors: string[]
  height: number
  heightStatusText: string
  width: number
  widthStatusText: string
  noise: number
  noiseStatusText: string
}>()

const emit = defineEmits([
  'set-init',
  'seed-input',
  'set-seed',
  'toggle-draw',
  'set-draw-state',
  'clear-seed',
  'height-slider-input',
  'height-number-input',
  'height-number-change',
  'width-slider-input',
  'width-number-input',
  'width-number-change',
  'noise-slider-input',
  'noise-number-input',
  'noise-number-change',
  'noise-preset',
])

// The repeating pattern is only a tool for writing the row, so it lives here and not in the link.
const patternText = ref('01')
const patternTimes = ref(10)

/** The pattern in the states of the current automaton. */
const pattern = computed(() => sanitizeStateString(patternText.value, props.width, props.colors.length))
const appended = computed(() => appendPattern(props.seedInputValue, pattern.value, patternTimes.value, props.width))

const patternStatusText = computed(() => {
  const size = pattern.value.length
  if (!size) {
    return 'enter the cells to repeat, e.g. 01 or 0011'
  }
  const rest = props.width % size
  return rest
    ? `${props.width} cells is not a multiple of ${size}: a filled row has a break in the pattern where its ends meet`
    : `the pattern fits the row exactly ${props.width / size} times`
})

function onPatternInput(event: Event): void {
  const input = event.target as HTMLInputElement
  patternText.value = sanitizeStateString(input.value, props.width, props.colors.length)
  input.value = patternText.value
}

function onPatternTimesInput(event: Event): void {
  patternTimes.value = Math.floor(Number((event.target as HTMLInputElement).value)) || 0
}
</script>

<template>
  <div class="ca-block">
    <h3 class="ca-block-title">Initial Conditions</h3>

    <div class="ca-fields">
      <div class="ca-field">
        <span class="ca-label">Start</span>
        <span class="ca-seg">
          <button type="button" :class="{ on: init === 'single' }" @click="emit('set-init', 'single')">single cell</button>
          <button type="button" :class="{ on: init === 'random' }" @click="emit('set-init', 'random')">random</button>
          <button type="button" :class="{ on: init === 'custom' }" @click="emit('set-init', 'custom')">custom field</button>
        </span>
        <button
          type="button"
          class="ca-draw-toggle"
          :class="{ on: drawMode }"
          :aria-pressed="drawMode"
          aria-label="Draw the initial row on the diagram with the pointer"
          @click="emit('toggle-draw')"
        >draw</button>
      </div>
    </div>

    <div v-if="drawMode" class="ca-draw-bar" role="group" aria-label="Drawing the initial row">
      <span class="ca-label">Paint with</span>
      <button
        v-for="(color, state) in colors"
        :key="state"
        type="button"
        class="ca-sq ca-sq--clickable ca-draw-swatch"
        :class="{ on: drawState === state }"
        :style="{ background: color }"
        :aria-pressed="drawState === state"
        :aria-label="`Paint with state ${state}`"
        :title="`state ${state}`"
        @click="emit('set-draw-state', state)"
      ></button>
      <button type="button" class="ca-link-btn" aria-label="Clear the initial row" @click="emit('clear-seed')">clear</button>
      <span class="ca-meter">Click or drag along the top edge of the diagram; the diagram is recomputed on release.</span>
    </div>

    <div class="ca-panel mt-2">
      <div class="ca-control ca-control--wide" v-if="init === 'custom'">
        <label class="ca-label">{{ seedLabelText }}</label>
        <input
          class="ca-input"
          type="text"
          inputmode="numeric"
          :maxlength="width"
          spellcheck="false"
          :placeholder="seedPlaceholder"
          :aria-label="seedLabelText"
          :value="seedInputValue"
          @input="emit('seed-input', $event)"
        />
        <div class="ca-meter">{{ seedStatusText }}</div>
        <div class="ca-seed-pattern" role="group" aria-label="Repeating pattern">
          <span class="ca-label">Repeat pattern</span>
          <input
            class="ca-input ca-seed-pattern-cells"
            type="text"
            spellcheck="false"
            autocomplete="off"
            placeholder="01"
            aria-label="Pattern to repeat"
            :maxlength="width"
            :value="pattern"
            @input="onPatternInput"
          />
          <span class="ca-label" aria-hidden="true">×</span>
          <input
            class="ca-number ca-number--sm"
            type="number"
            min="1"
            step="1"
            aria-label="How many times to repeat the pattern"
            :max="width"
            :value="patternTimes || ''"
            @input="onPatternTimesInput"
          />
          <button
            type="button"
            title="append the repeated pattern to the end of the row"
            :disabled="appended === seedInputValue"
            @click="emit('set-seed', appended)"
          >add</button>
          <button
            type="button"
            title="replace the row with the pattern repeated over its whole width"
            :disabled="!pattern"
            @click="emit('set-seed', fillWithPattern(pattern, width))"
          >fill the row</button>
          <button
            v-if="!drawMode && seedInputValue"
            type="button"
            class="ca-link-btn"
            aria-label="Clear the initial row"
            @click="emit('clear-seed')"
          >clear</button>
        </div>
        <div class="ca-meter">{{ patternStatusText }}</div>
      </div>

      <div class="ca-control">
        <label class="ca-label">Generation height</label>
        <div class="ca-inline">
          <input
            class="ca-slider"
            type="range"
            min="40"
            max="640"
            step="1"
            aria-label="Generation height"
            :value="height"
            @input="emit('height-slider-input', $event)"
          />
          <input
            class="ca-number"
            type="number"
            min="40"
            step="1"
            aria-label="Generation height"
            :value="height"
            @input="emit('height-number-input', $event)"
            @change="emit('height-number-change')"
          />
        </div>
        <div class="ca-meter">{{ heightStatusText }}</div>
      </div>

      <div class="ca-control">
        <label class="ca-label">Generation width</label>
        <div class="ca-inline">
          <input
            class="ca-slider"
            type="range"
            min="11"
            max="801"
            step="2"
            aria-label="Generation width"
            :value="width"
            @input="emit('width-slider-input', $event)"
          />
          <input
            class="ca-number"
            type="number"
            min="11"
            max="801"
            step="2"
            aria-label="Generation width"
            :value="width"
            @input="emit('width-number-input', $event)"
            @change="emit('width-number-change')"
          />
        </div>
        <div class="ca-meter">{{ widthStatusText }}</div>
      </div>

      <div class="ca-control">
        <label class="ca-label">Noise probability (against the rule)</label>
        <div class="ca-inline">
          <input
            class="ca-slider"
            type="range"
            min="0"
            max="1"
            step="0.001"
            aria-label="Noise probability (against the rule)"
            :value="noise"
            @input="emit('noise-slider-input', $event)"
          />
          <input
            class="ca-number"
            type="number"
            min="0"
            max="1"
            step="0.001"
            aria-label="Noise probability (against the rule)"
            :value="noise"
            @input="emit('noise-number-input', $event)"
            @change="emit('noise-number-change')"
          />
          <span class="ca-out">{{ noise }}%</span>
        </div>
        <span class="ca-seg">
          <button type="button" :class="{ on: noise === 0.1 }" @click="emit('noise-preset', 0.1)">0.1%</button>
          <button type="button" :class="{ on: noise === 0.01 }" @click="emit('noise-preset', 0.01)">0.01%</button>
          <button type="button" :class="{ on: noise === 0.001 }" @click="emit('noise-preset', 0.001)">0.001%</button>
        </span>
        <div class="ca-meter">{{ noiseStatusText }}</div>
      </div>
    </div>
  </div>
</template>
