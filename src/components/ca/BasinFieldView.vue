<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import { packBasins, type BasinLayout, type BasinNode } from '../../utils/ca03/basinLayout'

const props = withDefaults(defineProps<{
  layouts: BasinLayout[]
  formatState: (id: number) => string
  selected?: number | null
}>(), { selected: null })

const emit = defineEmits<{ select: [id: number] }>()

const GAP = 16
const CAPTION = 16
const EDGE_LIMIT = 5000
/** A small ring may be enlarged at most this much when fitted. */
const MAX_FIT_SCALE = 2
const LABEL_PX = 12
const MIN_CELL = 48
/** Room around the picture, for the dots that stick out of their layout. */
const FIT_PAD = 14

const boxEl = ref<HTMLElement | null>(null)
const svgEl = ref<SVGSVGElement | null>(null)
const boxW = ref(0)
const boxH = ref(0)
const view = reactive({ scale: 1, tx: 0, ty: 0 })
const dragging = ref(false)

let observer: ResizeObserver | null = null
let needFit = true

interface Line { x1: number; y1: number; x2: number; y2: number; a: number; b: number }
interface Basin {
  i: number
  layout: BasinLayout
  x: number
  y: number
  heavy: boolean
  maxDepth: number
  cycleSet: Set<number>
  lines: Line[]
}

const packing = computed(() => packBasins(
  // A tiny basin keeps some room, or the numbers of its neighbours run together.
  props.layouts.map((l) => ({ width: Math.max(l.width, MIN_CELL), height: l.height + CAPTION })),
  boxW.value > 0 ? boxW.value - 2 * FIT_PAD : 800,
  boxH.value > 0 ? boxH.value - 2 * FIT_PAD : 400,
  GAP,
))

const basins = computed<Basin[]>(() => {
  const places = packing.value.positions
  return props.layouts.map((layout, i) => {
    let maxDepth = 0
    const pos = new Map<number, BasinNode>()
    for (const node of layout.nodes) {
      pos.set(node.id, node)
      if (node.depth > maxDepth) maxDepth = node.depth
    }
    const heavy = layout.nodes.length > EDGE_LIMIT
    const lines: Line[] = []
    if (!heavy) {
      for (const [a, b] of layout.edges) {
        const p = pos.get(a)
        const q = pos.get(b)
        if (p && q) lines.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, a, b })
      }
    }
    return {
      i, layout, heavy, maxDepth, cycleSet: new Set(layout.cycle), lines, x: places[i].x, y: places[i].y,
    }
  })
})

const anyHeavy = computed(() => basins.value.some((b) => b.heavy))
const summary = computed(() => {
  const nodes = props.layouts.reduce((s, l) => s + l.nodes.length, 0)
  return props.layouts.length
    ? `Basin field: ${props.layouts.length} basin(s), ${nodes} states`
    : 'Basin field: no data'
})

// The way from the selected state down to its cycle.
const nextMap = computed(() => {
  const m = new Map<number, number>()
  for (const l of props.layouts) for (const [a, b] of l.edges) if (!m.has(a)) m.set(a, b)
  return m
})
const pathSet = computed(() => {
  const out = new Set<number>()
  const s = props.selected
  if (s == null) return out
  const cycles = new Set(props.layouts.flatMap((l) => l.cycle))
  let cur: number | undefined = s
  for (let g = 0; cur !== undefined && g < 1e6; g++) {
    out.add(cur)
    if (cycles.has(cur)) break
    cur = nextMap.value.get(cur)
  }
  return out
})
const onPath = (id: number) => pathSet.value.has(id)

// The keyboard: one tab stop for the whole picture (a roving tabindex), arrows walk the states.
// The order is basin by basin, each from its cycle outwards, as the layout lists the nodes.
const keysId = useId()
const order = computed(() => props.layouts.flatMap((l) => l.nodes.map((n) => n.id)))
const indexOf = computed(() => new Map(order.value.map((id, i) => [id, i])))
const basinStarts = computed(() => {
  const starts: number[] = []
  let at = 0
  for (const l of props.layouts) {
    starts.push(at)
    at += l.nodes.length
  }
  return starts
})
const focused = ref<number | null>(null)
const activeId = computed(() => {
  for (const id of [focused.value, props.selected]) if (id != null && indexOf.value.has(id)) return id
  return order.value[0] ?? null
})
function basinAt(index: number): number {
  const starts = basinStarts.value
  let b = 0
  while (b + 1 < starts.length && starts[b + 1] <= index) b++
  return b
}
const activeBasin = computed(() => (activeId.value == null ? -1 : basinAt(indexOf.value.get(activeId.value)!)))
// v-memo of a basin only needs the active id when the active dot is its own.
const activeIn = (b: Basin) => (activeBasin.value === b.i ? activeId.value : null)

function moveTo(index: number): void {
  const id = order.value[clamp(index, 0, order.value.length - 1)]
  if (id === undefined) return
  focused.value = id
  void nextTick(() => {
    const el = svgEl.value?.querySelector?.(`[data-node="${id}"]`) as SVGElement | null | undefined
    el?.focus?.()
  })
}
const basinStep = (index: number, dir: 1 | -1) =>
  basinStarts.value[clamp(basinAt(index) + dir, 0, basinStarts.value.length - 1)]
function onNodeKey(e: KeyboardEvent, id: number): void {
  const at = indexOf.value.get(id) ?? 0
  switch (e.key) {
    case 'Enter':
    case ' ':
      e.preventDefault()
      focused.value = id
      emit('select', id)
      return
    case 'ArrowRight':
    case 'ArrowDown':
      e.preventDefault()
      moveTo(at + 1)
      return
    case 'ArrowLeft':
    case 'ArrowUp':
      e.preventDefault()
      moveTo(at - 1)
      return
    case 'PageDown':
      e.preventDefault()
      moveTo(basinStep(at, 1))
      return
    case 'PageUp':
      e.preventDefault()
      moveTo(basinStep(at, -1))
      return
    case 'Home':
      e.preventDefault()
      moveTo(0)
      return
    case 'End':
      e.preventDefault()
      moveTo(order.value.length - 1)
  }
}
const nodeLabel = (b: Basin, n: BasinNode) => `state ${props.formatState(n.id)}, basin ${b.i + 1}, depth ${n.depth}, `
  + (b.cycleSet.has(n.id) ? 'on the cycle' : 'not on the cycle')

const caption = (b: Basin) =>
  `basin ${b.i + 1}: cycle of ${b.layout.cycle.length}, ${b.layout.nodes.length} states, depth ${b.maxDepth}`
// The number stays readable at any zoom: it is sized against the scale.
const labelSize = computed(() => LABEL_PX / view.scale)
const nodeClass = (b: Basin, n: BasinNode) => ['ca03-node',
  props.selected === n.id ? 'ca03-node--sel' : onPath(n.id) ? 'ca03-node--path' : b.cycleSet.has(n.id) ? 'ca03-node--cycle' : '']
const nodeR = (b: Basin, n: BasinNode) => (b.cycleSet.has(n.id) ? 7 : props.selected === n.id ? 6 : 3.5)
const nodeOpacity = (b: Basin, n: BasinNode) =>
  (b.maxDepth > 0 ? Math.max(0.35, 1 - 0.65 * n.depth / b.maxDepth) : 1)

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
function zoomAt(mx: number, my: number, target: number): void {
  const s = clamp(target, 0.02, 20)
  const ratio = s / view.scale
  view.tx = mx - (mx - view.tx) * ratio
  view.ty = my - (my - view.ty) * ratio
  view.scale = s
}
function zoomBy(factor: number): void {
  zoomAt(boxW.value / 2, boxH.value / 2, view.scale * factor)
}
// The panel sits in a scrolling page: a plain wheel keeps scrolling it, Ctrl/Cmd + wheel zooms.
function onWheel(e: WheelEvent): void {
  if (!e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  const r = svgEl.value?.getBoundingClientRect()
  if (r) zoomAt(e.clientX - r.left, e.clientY - r.top, view.scale * Math.exp(-e.deltaY * 0.0015))
}

let drag: { id: number; x: number; y: number; moved: boolean } | null = null
let suppressClick = false
function onDown(e: PointerEvent): void {
  if (e.button !== 0) return
  suppressClick = false
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
  dragging.value = true
}
function onMove(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.id) return
  // Released outside the picture before the capture: no pointerup came here, so end the drag now.
  if (e.buttons === 0) {
    drag = null
    dragging.value = false
    return
  }
  const dx = e.clientX - drag.x
  const dy = e.clientY - drag.y
  if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 3) {
    drag.moved = true
    // Capture only a real drag: capturing on press would take the click away from the dot.
    svgEl.value?.setPointerCapture?.(e.pointerId)
  }
  if (!drag.moved) return
  view.tx += dx
  view.ty += dy
  drag.x = e.clientX
  drag.y = e.clientY
}
function onUp(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.id) return
  suppressClick = drag.moved
  drag = null
  dragging.value = false
}
function onNodeClick(id: number): void {
  if (suppressClick) {
    suppressClick = false
    return
  }
  focused.value = id
  emit('select', id)
}

function fitView(): void {
  const { width: w, height: h } = packing.value
  if (!w || !h || boxW.value <= 0 || boxH.value <= 0) return
  const s = clamp(Math.min((boxW.value - 2 * FIT_PAD) / w, (boxH.value - 2 * FIT_PAD) / h), 0.02, MAX_FIT_SCALE)
  view.scale = s
  view.tx = (boxW.value - w * s) / 2
  view.ty = (boxH.value - h * s) / 2
  needFit = false
}

watch(() => props.layouts, () => {
  needFit = true
  fitView()
})
watch(packing, () => {
  if (needFit) fitView()
})

onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver((entries) => {
    const r = entries[entries.length - 1].contentRect
    const grew = r.width !== boxW.value
    boxW.value = r.width
    boxH.value = r.height
    if (r.width > 0 && r.height > 0 && (needFit || grew)) fitView()
  })
  if (boxEl.value) observer.observe(boxEl.value)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <div class="ca03-basin-field">
    <div class="ca-inline ca03-wrap">
      <button type="button" aria-label="Zoom in" @click="zoomBy(1.3)">+</button>
      <button type="button" aria-label="Zoom out" @click="zoomBy(1 / 1.3)">−</button>
      <button type="button" @click="fitView">fit</button>
      <span class="ca-meter">Drag to move; Ctrl + wheel zooms. Click a dot to read its state.</span>
      <span :id="keysId" class="ca-meter">Keys: Tab into the picture, arrows step through the states of a basin from its cycle out, Page Up / Page Down go to another basin, Enter or Space reads the state.</span>
      <span v-if="anyHeavy" class="ca-meter">Above {{ EDGE_LIMIT }} states the lines are hidden.</span>
    </div>
    <div ref="boxEl" class="ca03-basin-stage">
      <svg
        ref="svgEl"
        class="ca03-basin-svg"
        :class="{ 'ca03-basin-svg--drag': dragging }"
        role="group"
        :aria-label="summary"
        :aria-describedby="keysId"
        @wheel="onWheel"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
      >
        <g :transform="`translate(${view.tx} ${view.ty}) scale(${view.scale})`">
          <!-- v-memo: moving the picture must not rediff thousands of dots. -->
          <g v-for="b in basins" :key="b.i" v-memo="[b, selected, labelSize, activeIn(b)]" :transform="`translate(${b.x} ${b.y})`">
            <text class="ca03-basin-caption" :y="labelSize" :font-size="labelSize"><title>{{ caption(b) }}</title>{{ b.i + 1 }}</text>
            <g :transform="`translate(0 ${CAPTION})`">
              <line
                v-for="(e, j) in b.lines"
                :key="j"
                :class="['ca03-edge', { 'ca03-edge--hi': onPath(e.a) && onPath(e.b) }]"
                :x1="e.x1"
                :y1="e.y1"
                :x2="e.x2"
                :y2="e.y2"
              />
              <circle
                v-for="n in b.layout.nodes"
                :key="n.id"
                :class="nodeClass(b, n)"
                :cx="n.x"
                :cy="n.y"
                :r="nodeR(b, n)"
                :opacity="nodeOpacity(b, n)"
                role="button"
                :aria-label="nodeLabel(b, n)"
                :aria-pressed="selected === n.id"
                :data-node="n.id"
                :tabindex="activeId === n.id ? 0 : -1"
                @click="onNodeClick(n.id)"
                @keydown="onNodeKey($event, n.id)"
              ><title>{{ nodeLabel(b, n) }}</title></circle>
            </g>
          </g>
        </g>
      </svg>
    </div>
  </div>
</template>
