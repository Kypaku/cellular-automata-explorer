// Обмен паттернами одномерных клеточных автоматов с Golly: RLE-строки,
// Wolfram-номера правил и текст .rule-файлов.
// Table index = sum(s_i*k^(n-1-i)), most significant cell on the left.

import type { CARule } from './rule'
export type { CARule } from './rule'

// Ошибка разбора: pos — номер символа (0-based) в исходном тексте.
const fail = (pos: number, msg: string): never => {
  throw new SyntaxError(`${msg} (символ ${pos})`);
};

/** RLE Golly для одной строки; хвостовые нули отбрасываются. */
export function encodeRLE(row: Uint8Array, k: number, rule?: string): string {
  let end = row.length;
  while (end > 0 && row[end - 1] === 0) end--;
  const sym = (s: number): string => {
    if (k === 2) return s === 0 ? 'b' : 'o';
    if (s > 24) throw new RangeError(`encodeRLE: состояние ${s} > 24 не кодируется (A..X)`);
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
  let rule: string | undefined;
  for (;;) { // заголовок: пары «ключ = значение» через запятую, порядок произвольный
    const ks = i;
    while (i < len && /[A-Za-z]/.test(text[i])) i++;
    const key = text.slice(ks, i).toLowerCase();
    if (!key) fail(ks, 'ожидалось имя поля заголовка');
    ws();
    if (text[i] !== '=') fail(i, "в заголовке ожидался '='");
    i++;
    ws();
    if (key === 'rule') {
      const vs = i;
      while (i < len && text[i] !== ',' && text[i] !== '\n' && text[i] !== '\r') i++;
      rule = text.slice(vs, i).trim() || undefined;
    } else if (key === 'x' || key === 'y') {
      const ns = i;
      while (i < len && text[i] >= '0' && text[i] <= '9') i++;
      if (ns === i) fail(ns, `для поля «${key}» ожидалось число`);
      if (key === 'x') width = +text.slice(ns, i); // y для разбора тела не нужна
    } else fail(ks, `неизвестное поле «${key}»`);
    ws();
    if (text[i] !== ',') break;
    i++;
    ws();
  }
  if (width < 0) fail(i, 'в заголовке нет поля x');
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
    if (t === '') fail(len, "нет завершающего «!»");
    if (t === '!') { i++; bang = true; break; }
    if (t === '$') { // «3$» — конец строки и две пустые строки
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
    else s = fail(i, `недопустимый символ «${t}»`);
    i++;
    if (s > maxState) maxState = s;
    for (let r = 0; r < rep; r++) {
      if (cur.length >= width) fail(cs, 'строка длиннее заявленного x');
      cur.push(s);
    }
  }
  if (!bang) fail(len, "нет завершающего «!»");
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
  if (rule.n !== 3) throw new RangeError(`toRuleTable: требуется n = 3, получено n = ${rule.n}`);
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
