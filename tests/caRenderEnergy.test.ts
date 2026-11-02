// tests/caRenderEnergy.test.ts
import { describe, expect, it, vi } from 'vitest'
import { evolveStepDescendantsEnergy, extendDiagramEnergy, renderDiagramEnergy } from '../src/utils/caRenderEnergy'
import type { CaConfig } from '../src/types/ca'
import { CA_PIXEL_SIZE, stateColor } from '../src/constants/ca'

function makeConfig(states = 5): CaConfig {
  return {
    states,
    maxDigit: states - 1,
    totalisticDigits: states,
    totalisticMax: 0,
    localDigits: 3,
    neighborhood: 3,
    radius: 1,
    depth: 1,
    taps: 3,
  }
}

/** Таблица эмиссии: { состояние: [левый, центр, правый] }, индекс = (s-1)*3+slot. */
function makeEmission(states: number, table: Record<number, [number, number, number]>): number[] {
  const emission: number[] = new Array(states * 3).fill(0)
  for (const [key, slots] of Object.entries(table)) {
    const i = Number(key) - 1
    emission[i * 3] = slots[0]
    emission[i * 3 + 1] = slots[1]
    emission[i * 3 + 2] = slots[2]
  }
  return emission
}

function rows(width: number, stateVals: number[], energyVals?: number[]) {
  const stateRow = new Uint8Array(width)
  const energyRow = new Float64Array(width)
  stateVals.forEach((v, i) => {
    stateRow[i] = v
  })
  if (energyVals) energyVals.forEach((v, i) => {
    energyRow[i] = v
  })
  else stateVals.forEach((v, i) => {
    energyRow[i] = v ? 1 : 0
  })
  return { stateRow, energyRow }
}

function energySum(row: Float64Array): number {
  let sum = 0
  for (let i = 0; i < row.length; i++) sum += row[i]
  return sum
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

/** Копия energyFill из модуля: ожидаемый цвет состояния s при яркости t. */
function blend(s: number, t: number): string {
  const c = hexToRgb(stateColor(s))
  const bg = hexToRgb(stateColor(0))
  const r = Math.round(bg[0] + (c[0] - bg[0]) * t)
  const g = Math.round(bg[1] + (c[1] - bg[1]) * t)
  const b = Math.round(bg[2] + (c[2] - bg[2]) * t)
  return `rgb(${r},${g},${b})`
}

function makeCtx() {
  const calls: Array<{ color: string; rect: [number, number, number, number] }> = []
  const ctx = {
    fillStyle: '',
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      calls.push({ color: ctx.fillStyle, rect: [x, y, w, h] })
    }),
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls }
}

describe('evolveStepDescendantsEnergy', () => {
  it('передаёт всю энергию единственному центральному потомку', () => {
    const { stateRow, energyRow } = rows(5, [0, 0, 1, 0, 0], [0, 0, 8, 0, 0])
    const emission = makeEmission(5, { 1: [0, 1, 0] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 5, makeConfig(), emission, 'sum', 0)
    expect(Array.from(states)).toEqual([0, 0, 1, 0, 0])
    expect(Array.from(energy)).toEqual([0, 0, 8, 0, 0])
  })

  it('делит энергию 10 на троих потомков как 3+3+4 (остаток — одному)', () => {
    const { stateRow, energyRow } = rows(5, [0, 0, 1, 0, 0], [0, 0, 10, 0, 0])
    const emission = makeEmission(5, { 1: [1, 1, 1] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 5, makeConfig(), emission, 'sum', 0)
    expect(Array.from(states)).toEqual([0, 1, 1, 1, 0])
    expect(energySum(energy)).toBe(10)
    expect(Array.from(energy).sort((a, b) => a - b)).toEqual([0, 0, 3, 3, 4])
  })

  it('случайно раздаёт остаток разным потомкам от запуска к запуску', () => {
    const emission = makeEmission(5, { 1: [1, 1, 1] })
    const lucky = new Set<number>()
    for (let run = 0; run < 60; run++) {
      const { stateRow, energyRow } = rows(5, [0, 0, 1, 0, 0], [0, 0, 10, 0, 0])
      const { energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 5, makeConfig(), emission, 'sum', 0)
      expect(energySum(energy)).toBe(10)
      lucky.add(Array.from(energy).indexOf(4))
    }
    expect(lucky.size).toBeGreaterThanOrEqual(2)
  })

  it('не рождает потомков с нулевой энергией (1 энергия на 3 слота)', () => {
    const { stateRow, energyRow } = rows(5, [0, 0, 1, 0, 0], [0, 0, 1, 0, 0])
    const emission = makeEmission(5, { 1: [1, 1, 1] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 5, makeConfig(), emission, 'sum', 0)
    const arr = Array.from(energy)
    expect(arr.filter((e) => e > 0)).toEqual([1])
    expect(states[arr.indexOf(1)]).toBe(1)
  })

  it('игнорирует мёртвые клетки и живые клетки с нулевой энергией', () => {
    const { stateRow, energyRow } = rows(6, [0, 1, 2, 0, 0, 0], [5, 0, 0, 0, 0, 0])
    const emission = makeEmission(5, { 1: [1, 1, 1], 2: [1, 1, 1] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 6, makeConfig(), emission, 'sum', 0)
    expect(Array.from(states)).toEqual([0, 0, 0, 0, 0, 0])
    expect(Array.from(energy)).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('живой родитель без эмиссии теряет энергию (единственная утечка)', () => {
    const { stateRow, energyRow } = rows(5, [0, 0, 1, 0, 0], [0, 0, 7, 0, 0])
    const emission = makeEmission(5, { 1: [0, 0, 0] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 5, makeConfig(), emission, 'sum', 0)
    expect(Array.from(states)).toEqual([0, 0, 0, 0, 0])
    expect(energySum(energy)).toBe(0)
  })

  it('заворачивает левого потомка через левый край', () => {
    const { stateRow, energyRow } = rows(5, [1, 0, 0, 0, 0], [6, 0, 0, 0, 0])
    const emission = makeEmission(5, { 1: [1, 0, 0] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 5, makeConfig(), emission, 'sum', 0)
    expect(states[4]).toBe(1)
    expect(energy[4]).toBe(6)
    expect(energySum(energy)).toBe(6)
  })

  it('заворачивает правого потомка через правый край', () => {
    const { stateRow, energyRow } = rows(5, [0, 0, 0, 0, 1], [0, 0, 0, 0, 6])
    const emission = makeEmission(5, { 1: [0, 0, 1] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 5, makeConfig(), emission, 'sum', 0)
    expect(states[0]).toBe(1)
    expect(energy[0]).toBe(6)
  })

  it('при столкновении энергии складываются, состояния суммируются по модулю (sum)', () => {
    // родитель в клетке 1 (сост. 1) даёт правого потомка-двойку в клетку 2;
    // родитель в клетке 3 (сост. 2) даёт левого потомка-двойку в клетку 2
    const { stateRow, energyRow } = rows(7, [0, 1, 0, 2, 0, 0, 0], [0, 5, 0, 7, 0, 0, 0])
    const emission = makeEmission(5, { 1: [0, 0, 2], 2: [2, 0, 0] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 7, makeConfig(), emission, 'sum', 0)
    expect(energy[2]).toBe(12)
    expect(states[2]).toBe(4) // (2 + 0 + 2) mod 5
    expect(energySum(energy)).toBe(12)
  })

  it('если сумма столкновения даёт 0, берётся состояние сильнейшего вклада', () => {
    // (2 + 3 + 0) mod 5 = 0, но энергия 4 + 1 = 5 > 0 → фолбэк на вклад с энергией 4
    const { stateRow, energyRow } = rows(7, [0, 0, 1, 2, 0, 0, 0], [0, 0, 4, 1, 0, 0, 0])
    const emission = makeEmission(5, { 1: [0, 0, 2], 2: [0, 3, 0] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 7, makeConfig(), emission, 'sum', 0)
    expect(energy[3]).toBe(5)
    expect(states[3]).toBe(2)
  })

  // random по замыслу даёт любое состояние 0..states-1; 0 заменяется цветом сильнейшего вклада (3).
  it('в режиме random итог — любое живое состояние, энергия суммируется', () => {
    const { stateRow, energyRow } = rows(7, [0, 1, 0, 2, 0, 0, 0], [0, 5, 0, 7, 0, 0, 0])
    const emission = makeEmission(5, { 1: [0, 0, 2], 2: [3, 0, 0] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 7, makeConfig(), emission, 'random', 0)
    expect(energy[2]).toBe(12)
    expect(states[2]).toBeGreaterThanOrEqual(1)
    expect(states[2]).toBeLessThan(5)
  })

  it('при ширине 1 все три потомка ложатся в одну клетку, энергия сохраняется', () => {
    const { stateRow, energyRow } = rows(1, [1], [6])
    const emission = makeEmission(5, { 1: [1, 1, 1] })
    const { states, energy } = evolveStepDescendantsEnergy(stateRow, energyRow, 1, makeConfig(), emission, 'sum', 0)
    expect(energy[0]).toBe(6)
    expect(states[0]).not.toBe(0)
  })

  it('свойства на длинной серии: состояния в диапазоне, живые видны, энергия не растёт', () => {
    const width = 16
    const states = 5
    let seed = 123456789
    const rand = () => {
      seed = (seed * 48271) % 2147483647
      return seed / 2147483647
    }
    const stateRow = new Uint8Array(width)
    const energyRow = new Float64Array(width)
    for (let i = 0; i < width; i++) {
      stateRow[i] = Math.floor(rand() * states)
      energyRow[i] = stateRow[i] ? 1 + Math.floor(rand() * 10) : 0
    }
    const emission: number[] = []
    for (let s = 0; s < states; s++) {
      for (let slot = 0; slot < 3; slot++) emission.push(Math.floor(rand() * states))
    }
    let sRow: Uint8Array = stateRow
    let eRow: Float64Array = energyRow
    let prevSum = energySum(eRow)
    for (let step = 0; step < 25; step++) {
      const next = evolveStepDescendantsEnergy(sRow, eRow, width, makeConfig(states), emission, 'sum', 0)
      for (let i = 0; i < width; i++) {
        expect(next.states[i]).toBeLessThan(states)
        if (next.energy[i] > 0) expect(next.states[i]).not.toBe(0)
      }
      const sum = energySum(next.energy)
      expect(sum).toBeLessThanOrEqual(prevSum)
      prevSum = sum
      sRow = next.states
      eRow = next.energy
    }
  })
})

describe('renderDiagramEnergy', () => {
  it('возвращает height строк; первая строка равна начальной с initialEnergy', () => {
    const { ctx } = makeCtx()
    const initialRow = new Uint8Array([0, 1, 0, 0])
    const emission = makeEmission(5, { 1: [0, 1, 0] })
    const { states, energy } = renderDiagramEnergy({
      ctx, width: 4, height: 5, config: makeConfig(), emission,
      collisionMode: 'sum', collisionFixed: 0, initialRow, initialEnergy: 6,
    })
    expect(states.length).toBe(5)
    expect(energy.length).toBe(5)
    for (let y = 0; y < 5; y++) {
      expect(Array.from(states[y])).toEqual([0, 1, 0, 0])
      expect(Array.from(energy[y])).toEqual([0, 6, 0, 0])
    }
  })

  it('рисует один fillRect-фон и по одному fillRect на живую клетку', () => {
    const { ctx, calls } = makeCtx()
    const initialRow = new Uint8Array([0, 1, 0, 0])
    const emission = makeEmission(5, { 1: [0, 1, 0] })
    renderDiagramEnergy({
      ctx, width: 4, height: 3, config: makeConfig(), emission,
      collisionMode: 'sum', collisionFixed: 0, initialRow, initialEnergy: 6,
    })
    expect(calls.length).toBe(4) // фон + 3 строки × 1 живая клетка
    expect(calls[0].color).toBe(stateColor(0))
    expect(calls[0].rect).toEqual([0, 0, 4 * CA_PIXEL_SIZE, 3 * CA_PIXEL_SIZE])
    for (let k = 1; k < calls.length; k++) {
      expect(calls[k].rect).toEqual([CA_PIXEL_SIZE, (k - 1) * CA_PIXEL_SIZE, CA_PIXEL_SIZE, CA_PIXEL_SIZE])
    }
  })

  it('яркость цвета = 0.25 + 0.75 * энергия / максимум', () => {
    const { ctx, calls } = makeCtx()
    const initialRow = new Uint8Array([0, 1, 0, 0])
    const emission = makeEmission(5, { 1: [1, 1, 1] })
    const { energy } = renderDiagramEnergy({
      ctx, width: 4, height: 2, config: makeConfig(), emission,
      collisionMode: 'sum', collisionFixed: 0, initialRow, initialEnergy: 9,
    })
    expect(Array.from(energy[1])).toEqual([3, 3, 3, 0]) // 9 делится на троих без остатка
    const cellColors = calls.slice(1).map((c) => c.color)
    expect(cellColors[0]).toBe(blend(1, 1)) // строка 0: энергия 9 = максимум
    expect(cellColors[1]).toBe(blend(1, 0.5)) // строка 1: 3/9 → t = 0.5
    expect(cellColors[2]).toBe(blend(1, 0.5))
    expect(cellColors[3]).toBe(blend(1, 0.5))
  })

  it('при initialEnergy = 0 рисуется только фон, эволюции нет', () => {
    const { ctx, calls } = makeCtx()
    const initialRow = new Uint8Array([0, 2, 0, 1])
    const emission = makeEmission(5, { 1: [1, 1, 1], 2: [1, 1, 1] })
    const { states, energy } = renderDiagramEnergy({
      ctx, width: 4, height: 3, config: makeConfig(), emission,
      collisionMode: 'sum', collisionFixed: 0, initialRow, initialEnergy: 0,
    })
    expect(calls.length).toBe(1) // только фон
    expect(Array.from(states[0])).toEqual([0, 2, 0, 1])
    for (let y = 0; y < 3; y++) expect(energySum(energy[y])).toBe(0)
  })
})

describe('extendDiagramEnergy', () => {
  it('продолжает эволюцию с последней строки и её энергии', () => {
    const emission = makeEmission(5, { 1: [0, 1, 0] })
    const base = renderDiagramEnergy({
      ctx: makeCtx().ctx, width: 4, height: 2, config: makeConfig(), emission,
      collisionMode: 'sum', collisionFixed: 0,
      initialRow: new Uint8Array([0, 1, 0, 0]), initialEnergy: 6,
    })
    const { ctx, calls } = makeCtx()
    const extended = extendDiagramEnergy({
      ctx, width: 4, config: makeConfig(), emission,
      collisionMode: 'sum', collisionFixed: 0,
      previousStates: base.states, previousEnergy: base.energy, extraRows: 2,
    })
    expect(extended.states.length).toBe(4)
    expect(extended.energy.length).toBe(4)
    expect(Array.from(extended.states[0])).toEqual([0, 1, 0, 0])
    expect(Array.from(extended.states[1])).toEqual([0, 1, 0, 0])
    const next = evolveStepDescendantsEnergy(base.states[1], base.energy[1], 4, makeConfig(), emission, 'sum', 0)
    expect(Array.from(extended.states[2])).toEqual(Array.from(next.states))
    expect(Array.from(extended.energy[2])).toEqual(Array.from(next.energy))
    expect(Array.from(extended.states[3])).toEqual([0, 1, 0, 0])
    expect(extended.energy[3][1]).toBe(6)
    expect(calls.length).toBe(5) // фон + 4 строки × 1 живая клетка
  })

  it('стартует именно с энергии последней строки (не с начальной)', () => {
    const { ctx } = makeCtx()
    const prevStates = [new Uint8Array([0, 0, 0, 2])]
    const prevEnergy = [new Float64Array([0, 0, 0, 5])]
    const emission = makeEmission(5, { 2: [0, 0, 1] })
    const { states, energy } = extendDiagramEnergy({
      ctx, width: 4, config: makeConfig(), emission,
      collisionMode: 'sum', collisionFixed: 0,
      previousStates: prevStates, previousEnergy: prevEnergy, extraRows: 1,
    })
    expect(states.length).toBe(2)
    expect(states[1][0]).toBe(1) // правый потомок состояния 2 через правый край
    expect(energy[1][0]).toBe(5)
    expect(energySum(energy[1])).toBe(5)
  })

  it('с пустой историей рисует только фон и нулевые строки', () => {
    const { ctx, calls } = makeCtx()
    const { states, energy } = extendDiagramEnergy({
      ctx, width: 3, config: makeConfig(), emission: makeEmission(5, { 1: [1, 1, 1] }),
      collisionMode: 'sum', collisionFixed: 0,
      previousStates: [], previousEnergy: [], extraRows: 2,
    })
    expect(states.length).toBe(2)
    expect(calls.length).toBe(1) // только фон
    for (const row of energy) expect(energySum(row)).toBe(0)
  })

  it('extraRows = 0 возвращает прежние строки без изменений', () => {
    const { ctx } = makeCtx()
    const prevStates = [new Uint8Array([1, 0, 0]), new Uint8Array([0, 1, 0])]
    const prevEnergy = [new Float64Array([4, 0, 0]), new Float64Array([0, 4, 0])]
    const { states, energy } = extendDiagramEnergy({
      ctx, width: 3, config: makeConfig(), emission: makeEmission(5, { 1: [0, 1, 0] }),
      collisionMode: 'sum', collisionFixed: 0,
      previousStates: prevStates, previousEnergy: prevEnergy, extraRows: 0,
    })
    expect(states.length).toBe(2)
    expect(Array.from(states[1])).toEqual([0, 1, 0])
    expect(energy[1][1]).toBe(4)
  })
})
