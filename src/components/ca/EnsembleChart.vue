<script setup lang="ts">
import { computed } from 'vue'
import { chartGeometry, type Series } from '../../utils/ca03/ensemble'

const props = defineProps<{
  /** What the picture shows, for screen readers. */
  title: string
  curves: Array<{ label: string; series: Series }>
  /** Top of the value axis; the highest mean + σ when omitted. */
  yMax?: number
  /** A step to mark with a dashed line, e.g. the end of a fit. */
  mark?: number
}>()

const WIDTH = 320
const HEIGHT = 120

const steps = computed(() => Math.max(0, (props.curves[0]?.series.mean.length ?? 1) - 1))
const geometry = computed(() => chartGeometry(props.curves.map((c) => c.series), { width: WIDTH, height: HEIGHT, yMax: props.yMax }))
const top = computed(() => {
  const value = geometry.value.yMax
  return Number.isInteger(value) ? String(value) : value.toPrecision(3)
})
const markX = computed(() => {
  const g = geometry.value
  if (props.mark === undefined || steps.value === 0 || props.mark >= steps.value) return null
  return g.left + ((g.right - g.left) * props.mark) / steps.value
})
</script>

<template>
  <div class="ca03-chart">
    <svg class="ca03-chart-svg" :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" role="img" :aria-label="title">
      <line class="ca03-chart-axis" :x1="geometry.left" :y1="geometry.top" :x2="geometry.left" :y2="geometry.bottom" />
      <line class="ca03-chart-axis" :x1="geometry.left" :y1="geometry.bottom" :x2="geometry.right" :y2="geometry.bottom" />
      <line class="ca03-chart-grid" :x1="geometry.left" :y1="geometry.top" :x2="geometry.right" :y2="geometry.top" />
      <line v-if="markX !== null" class="ca03-chart-mark" :x1="markX" :y1="geometry.top" :x2="markX" :y2="geometry.bottom" />
      <g v-for="(curve, i) in geometry.curves" :key="i" :class="`ca03-chart-c${i % 6}`">
        <polygon class="ca03-chart-band" :points="curve.band" />
        <polyline class="ca03-chart-line" :points="curve.line" />
      </g>
      <text class="ca03-chart-tick" :x="geometry.left - 4" :y="geometry.top + 4" text-anchor="end">{{ top }}</text>
      <text class="ca03-chart-tick" :x="geometry.left - 4" :y="geometry.bottom" text-anchor="end">0</text>
      <text class="ca03-chart-tick" :x="geometry.left" :y="HEIGHT - 3">t = 0</text>
      <text class="ca03-chart-tick" :x="geometry.right" :y="HEIGHT - 3" text-anchor="end">{{ steps }}</text>
    </svg>
    <div class="ca03-chart-legend">
      <span v-for="(curve, i) in curves" :key="curve.label" class="ca03-chart-key" :class="`ca03-chart-c${i % 6}`">
        <span class="ca03-chart-swatch" aria-hidden="true"></span>{{ curve.label }}
      </span>
      <span class="ca-meter">line: mean, band: ±σ</span>
    </div>
  </div>
</template>
