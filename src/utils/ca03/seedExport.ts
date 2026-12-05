/**
 * ca-init.ts — воспроизводимые начальные строки и обмен (CSV/JSON)
 * для эволюции клеточного автомата. Без внешних зависимостей.
 */

/** Классический mulberry32: 32-битное зерно, выход равномерно в [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a 32: слово -> 32-битное зерно. */
export function seedFromString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Спецификация начальной строки. */
export interface InitSpec {
  length: number;
  k: number; // число состояний, 2..256
  seed: number | string; // для mode 'single' не используется
  density?: number; // вероятность ненулевой клетки (mode 'density')
  mode?: 'uniform' | 'density' | 'single' | 'block';
  blockLen?: number; // длина блока (mode 'block')
}

/** Начальная строка по спецификации; одинаковый seed -> одинаковый результат. */
export function randomRow(spec: InitSpec): Uint8Array {
  const { length, k } = spec;
  if (!Number.isInteger(length) || length < 1)
    throw new RangeError(`length must be integer >= 1, got ${length}`);
  if (!Number.isInteger(k) || k < 2 || k > 256)
    throw new RangeError(`k must be integer in 2..256, got ${k}`);
  const mode = spec.mode ?? 'uniform';
  // Вызов из JavaScript может передать опечатку — она не должна тихо стать 'uniform'.
  if (!['uniform', 'density', 'single', 'block'].includes(mode))
    throw new RangeError(`unknown mode ${String(mode)}`);
  const density = spec.density ?? 0.5;
  if (!(density >= 0 && density <= 1)) // NaN тоже отклоняется
    throw new RangeError(`density must be in [0, 1], got ${density}`);
  const row = new Uint8Array(length);
  if (mode === 'single') {
    row[length >> 1] = 1; // одна единица в центре
    return row;
  }
  const rnd = mulberry32(
    typeof spec.seed === 'number' ? spec.seed : seedFromString(spec.seed),
  );
  if (mode === 'block') {
    const b = spec.blockLen;
    if (typeof b !== 'number' || !Number.isInteger(b) || b < 1 || b > length)
      throw new RangeError(`blockLen must be integer in 1..${length}, got ${b}`);
    const start = (length - b) >> 1; // блок в центре, остальное нули
    for (let i = 0; i < b; i++) row[start + i] = 1 + Math.floor(rnd() * (k - 1));
    return row;
  }
  if (mode === 'density') {
    for (let i = 0; i < length; i++)
      if (rnd() < density) row[i] = 1 + Math.floor(rnd() * (k - 1)); // из 1..k-1 равновероятно
    return row;
  }
  for (let i = 0; i < length; i++) row[i] = Math.floor(rnd() * k); // uniform: 0..k-1
  return row;
}

/** Эволюция в CSV: строка на шаг, первая колонка — номер шага t. */
export function toCSV(
  rows: Uint8Array[],
  opts?: { header?: boolean; sep?: ',' | ';' | '\t' },
): string {
  const sep = opts?.sep ?? ',';
  const w = rows[0]?.length ?? 0;
  const lines: string[] = [];
  if (opts?.header)
    lines.push(['t', ...Array.from({ length: w }, (_, i) => `c${i}`)].join(sep));
  rows.forEach((row, t) => lines.push([t, ...row].join(sep)));
  return lines.join('\n');
}

/** Эволюция в JSON: при k <= 36 строка — цифры base36, иначе массив чисел. */
export function toJSON(rows: Uint8Array[], meta: Record<string, unknown>): string {
  const width = rows[0]?.length ?? 0;
  const maxV = rows.reduce((m, r) => r.reduce((x, v) => (v > x ? v : x), m), 0);
  const out = rows.map((r) =>
    maxV <= 35 ? Array.from(r, (v) => v.toString(36)).join('') : Array.from(r),
  );
  return JSON.stringify({ meta, width, steps: rows.length, rows: out });
}

/** Обратное к toJSON; при несовпадении ширины или битых данных — SyntaxError. */
export function fromJSON(text: string): {
  meta: Record<string, unknown>;
  rows: Uint8Array[];
} {
  const bad = (why: string): never => {
    throw new SyntaxError(why);
  };
  let obj: any;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    bad(`invalid JSON: ${(e as Error).message}`);
  }
  if (obj === null || typeof obj !== 'object') bad('expected an object');
  const { meta, width, steps, rows: raw } = obj;
  if (meta === null || typeof meta !== 'object') bad('meta must be an object');
  if (!Number.isInteger(width) || width < 0) bad(`bad width: ${width}`);
  if (!Array.isArray(raw)) bad('rows must be an array');
  if (steps !== raw.length) bad(`steps ${steps} != rows.length ${raw.length}`);
  const rows = raw.map((r: unknown, i: number) => {
    const vals: unknown[] =
      typeof r === 'string'
        ? Array.from(r, (ch) => parseInt(ch, 36))
        : Array.isArray(r)
          ? r
          : bad(`rows[${i}] must be string or number[]`);
    if (vals.length !== width) bad(`rows[${i}] width ${vals.length} != ${width}`);
    for (const v of vals)
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 255) bad(`rows[${i}] bad cell: ${v}`);
    return new Uint8Array(vals as number[]);
  });
  return { meta: meta as Record<string, unknown>, rows };
}

/** Таблица пакетного анализа: колонки — объединение ключей в порядке появления. */
export function batchToCSV(
  items: Array<Record<string, string | number | boolean | null>>,
  sep: ',' | ';' | '\t' = ',',
): string {
  // экранирование по RFC 4180: кавычки, разделитель, перевод строки
  const esc = (v: string | number | boolean | null | undefined): string => {
    const s = v === null || v === undefined ? '' : String(v);
    return s.includes('"') || s.includes(sep) || s.includes('\n') || s.includes('\r')
      ? '"' + s.replace(/"/g, '""') + '"'
      : s;
  };
  const cols: string[] = [];
  for (const it of items)
    for (const c of Object.keys(it)) if (!cols.includes(c)) cols.push(c);
  return [
    cols.map(esc).join(sep),
    ...items.map((it) => cols.map((c) => esc(it[c])).join(sep)),
  ].join('\n');
}
