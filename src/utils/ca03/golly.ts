// Обмен паттернами одномерных клеточных автоматов с Golly: RLE-строки,
// Wolfram-номера правил и текст .rule-файлов.
// Table index = sum(s_i*k^(n-1-i)), most significant cell on the left.

import type { CARule } from './rule'
export type { CARule } from './rule'

// Заголовок RLE задаёт размер памяти, поэтому x·y ограничен до выделения.
const RLE_MAX_CELLS = 4_000_000;
// Каждая строка — отдельный массив, даже пустая: число строк ограничено само по себе,
// иначе «x = 0, y = 10^15» проходит проверку x·y и тело «N$» съедает всю память.
const RLE_MAX_ROWS = 100_000;

// Ошибка разбора: pos — номер символа (0-based) в исходном тексте.
const fail = (pos: number, msg: string): never => {
  throw new SyntaxError(`${msg} (char ${pos})`);
};

/** RLE Golly для одной строки; хвостовые нули отбрасываются. */
export function encodeRLE(row: Uint8Array, k: number, rule?: string): string {
  let end = row.length;
  while (end > 0 && row[end - 1] === 0) end--;
  const sym = (s: number): string => {
    if (k === 2) return s === 0 ? 'b' : 'o';
    if (s > 24) throw new RangeError(`encodeRLE: state ${s} > 24 has no RLE symbol (A..X)`);
    return s === 0 ? '.' : String.fromCharCode(64 + s); // 1..24 → A..X
  };
  const toks: string[] = [];
  let i = 0;
  while (i < end) {
    const s = row[i];
    let run = 1;
    while (i + run < end && row[i + run] === s) run++;
    toks.push(run > 1 ? String(run) + sym(s) : sym(s));
    i += run;
  }
  const lines: string[] = [];
  let cur = '';
  for (const t of toks) { // перенос только между токенами; строка тела ≤ 70 символов
    if (cur && cur.length + t.length > 70) { lines.push(cur); cur = t; } else cur += t;
  }
  if (cur) lines.push(cur);
  const head = `x = ${end}, y = 1${rule !== undefined ? `, rule = ${rule}` : ''}`;
  return `${head}\n${lines.join('\n')}!`;
}

/** Разбор RLE Golly; позиции ошибок — номера символов (0-based). */
export function decodeRLE(text: string): { rows: Uint8Array[]; width: number; k: number; rule?: string } {
  const len = text.length;
  let i = 0;
  const ws = () => { while (i < len && ' \t\r\n'.includes(text[i])) i++; };
  ws();
  while (i < len && text[i] === '#') { // строки-комментарии «#…»
    while (i < len && text[i] !== '\n') i++;
    ws();
  }
  let width = -1;
  let height = -1;
  let rule: string | undefined;
  for (;;) { // заголовок: пары «ключ = значение» через запятую, порядок произвольный
    const ks = i;
    while (i < len && /[A-Za-z]/.test(text[i])) i++;
    const key = text.slice(ks, i).toLowerCase();
    if (!key) fail(ks, 'expected a header field name');
    ws();
    if (text[i] !== '=') fail(i, "expected '=' in the header");
    i++;
    ws();
    if (key === 'rule') {
      const vs = i;
      while (i < len && text[i] !== ',' && text[i] !== '\n' && text[i] !== '\r') i++;
      rule = text.slice(vs, i).trim() || undefined;
    } else if (key === 'x' || key === 'y') {
      const ns = i;
      while (i < len && text[i] >= '0' && text[i] <= '9') i++;
      if (ns === i) fail(ns, `header field "${key}" needs a number`);
      if (key === 'x') width = +text.slice(ns, i);
      else height = +text.slice(ns, i);
    } else fail(ks, `unknown header field "${key}"`);
    ws();
    if (text[i] !== ',') break;
    i++;
    ws();
  }
  if (width < 0) fail(i, 'the header has no x field');
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || height < 1) fail(i, 'invalid x or y dimensions');
  if (width * height > RLE_MAX_CELLS) fail(i, `the pattern is too large: x * y is limited to ${RLE_MAX_CELLS} cells`);
  if (height > RLE_MAX_ROWS) fail(i, `the pattern is too large: y is limited to ${RLE_MAX_ROWS} rows`);
  const rows: number[][] = [];
  let cur: number[] = [];
  let maxState = 0;
  let multistate = false; // true, если встретились «.» или A..X
  let bang = false;
  while (i < len) {
    const c = text[i];
    if (' \t\r\n'.includes(c)) { i++; continue; }
    if (c === '#') { while (i < len && text[i] !== '\n') i++; continue; }
    const cs = i;
    let count = 0;
    while (i < len && text[i] >= '0' && text[i] <= '9') count = count * 10 + (text.charCodeAt(i++) - 48);
    const rep = count > 0 ? count : 1;
    const t = i < len ? text[i] : '';
    if (t === '') fail(len, 'the closing "!" is missing');
    if (t === '!') { i++; bang = true; break; }
    if (t === '$') { // «3$» — конец строки и две пустые строки
      if (rows.length + rep > height) fail(cs, 'the body exceeds the declared y');
      i++;
      rows.push(cur); // исправлено основным: текущая строка — до пустых
      for (let r = 1; r < rep; r++) rows.push([]);
      cur = [];
      continue;
    }
    let s: number;
    if (t === 'b' || t === 'o') s = t === 'o' ? 1 : 0;
    else if (t === '.') { s = 0; multistate = true; }
    else if (t >= 'A' && t <= 'X') { s = t.charCodeAt(0) - 64; multistate = true; }
    else s = fail(i, `invalid symbol "${t}"`);
    i++;
    if (rows.length >= height) fail(cs, 'the body exceeds the declared y');
    if (s > maxState) maxState = s;
    for (let r = 0; r < rep; r++) {
      if (cur.length >= width) fail(cs, 'a row is longer than the declared x');
      cur.push(s);
    }
  }
  if (!bang) fail(len, 'the closing "!" is missing');
  if (text.slice(i).replace(/#[^\r\n]*/g, '').trim()) fail(i, 'unexpected data after "!"');
  if (cur.length > 0) rows.push(cur); // последняя строка без «$»
  const filled = rows.map(r => { // короткие строки дополняются нулями до width
    const u = new Uint8Array(width);
    u.set(r);
    return u;
  });
  const k = multistate ? maxState + 1 : 2; // b/o → k = 2, иначе 1 + макс. состояние
  return rule !== undefined ? { rows: filled, width, k, rule } : { rows: filled, width, k };
}

/** «W<номер Вольфрама>» для k = 2, n = 3; бит номера 4l+2m+r = f(l,m,r). */
export function ruleToGolly(rule: CARule): string | null {
  if (rule.k !== 2 || rule.n !== 3 || rule.table.length < 8) return null;
  let w = 0;
  for (let l = 0; l < 2; l++)
    for (let m = 0; m < 2; m++)
      for (let r = 0; r < 2; r++)
        if (rule.table[4 * l + 2 * m + r] & 1) w |= 1 << (4 * l + 2 * m + r);
  return `W${w}`;
}

/** Обратно к ruleToGolly для «W0»..«W255» (регистр неважен). */
export function gollyToRule(s: string): CARule | null {
  const m = /^W(\d{1,3})$/i.exec(s.trim());
  if (!m || +m[1] > 255) return null;
  const w = +m[1];
  const table: number[] = [];
  for (let l = 0; l < 2; l++)
    for (let c = 0; c < 2; c++)
      for (let r = 0; r < 2; r++)
        table[4 * l + 2 * c + r] = (w >> (4 * l + 2 * c + r)) & 1;
  return { k: 2, n: 3, D: 1, mode: 'local', table };
}

/** Текст .rule-файла Golly; переходы «C,W,E,C'» (n = 3 → oneDimensional). */
export function toRuleTable(rule: CARule, name: string): string {
  if (rule.n !== 3) throw new RangeError(`toRuleTable: needs n = 3, got n = ${rule.n}`);
  const out = [`@RULE ${name}`, '', '@TABLE', `n_states: ${rule.k}`,
    'neighborhood: oneDimensional', 'symmetries: none', ''];
  const k = rule.k; // Golly: неупомянутый переход оставляет состояние — пишем только C' ≠ C
  for (let c = 0; c < k; c++)
    for (let w = 0; w < k; w++)
      for (let e = 0; e < k; e++) {
        const ns = rule.table[k * k * w + k * c + e] | 0; // project table order
        if (ns !== c) out.push(`${c},${w},${e},${ns}`);
      }
  return out.join('\n') + '\n';
}

const RULE_FILE_MAX_CHARS = 2_000_000;
const RULE_FILE_MAX_EXPANSIONS = 5e7;

/**
 * Reads the @TABLE part of a 1D Golly .rule file, or a bare table: `n_states`,
 * `neighborhood: oneDimensional`, `symmetries`, `var`, transitions `C,W,E,C'`.
 * As in Golly the first matching line wins, an unmentioned case keeps C, and
 * a variable repeated within one line takes the same value everywhere.
 */
export function parseRuleTable(text: string): { name: string; rule: CARule } {
  if (text.length > RULE_FILE_MAX_CHARS) throw new RangeError('The .rule text is too long.');
  const bad = (line: number, msg: string): never => {
    throw new SyntaxError(`${msg} (line ${line})`);
  };
  const all = text.split(/\r?\n/);
  let name = 'imported';
  let start = 0;
  let end = all.length;
  if (all.some((l) => l.trim().startsWith('@'))) {
    const at = all.findIndex((l) => /^\s*@TABLE\b/.test(l));
    if (at < 0) throw new SyntaxError('This .rule file has no @TABLE section; other sections are not supported.');
    start = at + 1;
    const stop = all.findIndex((l, i) => i >= start && l.trim().startsWith('@'));
    if (stop >= 0) end = stop;
    const head = all.find((l) => /^\s*@RULE\b/.test(l));
    if (head) name = head.trim().slice(5).trim() || name;
  }
  let k = 0;
  let neighborhood = '';
  let reflect = false;
  const vars = new Map<string, number[]>();
  const lines: Array<{ no: number; tokens: string[] }> = [];
  for (let i = start; i < end; i++) {
    const no = i + 1;
    const line = all[i].replace(/#.*$/, '').trim();
    if (!line) continue;
    const setting = /^(n_states|neighborhood|symmetries)\s*:\s*(\S+)$/.exec(line);
    if (setting) {
      const [, key, value] = setting;
      if (key === 'n_states') {
        // Переменные и переходы уже проверены по прежнему числу состояний.
        if ((vars.size > 0 || lines.length > 0) && +value !== k) bad(no, 'n_states cannot change after variables or transitions');
        k = +value;
      }
      else if (key === 'neighborhood') neighborhood = value;
      else if (value === 'reflect' || value === 'permute') reflect = true;
      else if (value !== 'none') bad(no, `Symmetry "${value}" does not apply to a 1D rule`);
      continue;
    }
    if (!Number.isInteger(k) || k < 2 || k > 36) bad(no, 'n_states must come first and be 2..36');
    if (neighborhood !== 'oneDimensional') {
      bad(no, `Only "neighborhood: oneDimensional" is supported${neighborhood ? `, not "${neighborhood}"` : ''}`);
    }
    const def = /^var\s+([^\s={]+)\s*=\s*\{(.*)\}$/.exec(line);
    if (def) {
      const values: number[] = [];
      for (const raw of def[2].split(',')) {
        const token = raw.trim();
        const known = vars.get(token);
        if (known) { values.push(...known); continue; }
        if (!/^\d+$/.test(token) || +token >= k) bad(no, `"${token}" in var ${def[1]} is neither a state nor a known variable`);
        values.push(+token);
      }
      vars.set(def[1], Array.from(new Set(values)));
      continue;
    }
    const tokens = line.includes(',')
      ? line.split(',').map((t) => t.trim())
      : k <= 10 && /^\d+$/.test(line) ? line.split('') : [line];
    if (tokens.length !== 4) bad(no, `Expected a transition C,W,E,C' and got "${line}"`);
    lines.push({ no, tokens });
  }
  if (!Number.isInteger(k) || k < 2 || k > 36) throw new SyntaxError('The .rule text has no valid n_states (2..36).');
  if (neighborhood !== 'oneDimensional') throw new SyntaxError('Only "neighborhood: oneDimensional" is supported.');

  const size = k * k * k;
  const table = new Array<number>(size);
  const seen = new Uint8Array(size);
  for (let c = 0; c < k; c++) for (let w = 0; w < k; w++) for (let e = 0; e < k; e++) table[k * k * w + k * c + e] = c;
  let filled = 0;
  let expansions = 0;
  const put = (c: number, w: number, e: number, out: number) => {
    const p = k * k * w + k * c + e;
    if (!seen[p]) { seen[p] = 1; table[p] = out; filled++; }
  };
  for (const { no, tokens } of lines) {
    const value = (token: string): number | null => {
      if (vars.has(token)) return null;
      if (!/^\d+$/.test(token) || +token >= k) bad(no, `"${token}" is neither a state below ${k} nor a variable`);
      return +token;
    };
    const inputs = tokens.slice(0, 3).map(value);
    const names = Array.from(new Set(tokens.slice(0, 3).filter((_, i) => inputs[i] === null)));
    const outLiteral = value(tokens[3]);
    if (outLiteral === null && !names.includes(tokens[3])) {
      bad(no, `The output "${tokens[3]}" is a variable that the inputs do not bind`);
    }
    if (filled === size) continue;
    const bound = new Map<string, number>();
    const at = (i: number) => inputs[i] ?? (bound.get(tokens[i]) as number);
    const walk = (depth: number): void => {
      if (depth === names.length) {
        if (++expansions > RULE_FILE_MAX_EXPANSIONS) throw new RangeError('The .rule table is too large to expand.');
        const out = outLiteral ?? (bound.get(tokens[3]) as number);
        put(at(0), at(1), at(2), out);
        if (reflect) put(at(0), at(2), at(1), out);
        return;
      }
      for (const v of vars.get(names[depth]) as number[]) { bound.set(names[depth], v); walk(depth + 1); }
    };
    walk(0);
  }
  return { name, rule: { k, n: 3, D: 1, mode: 'local', table } };
}
