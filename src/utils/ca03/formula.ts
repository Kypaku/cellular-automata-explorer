// Пользовательские правила клеточного автомата: формула -> таблица переходов.
// Разбор рекурсивным спуском, вычисление по AST (без eval / new Function).

import type { CARule } from './rule'
export type { CARule } from './rule'

export type Node =
  | { t: 'num'; v: number }
  | { t: 'var'; name: string; pos: number }
  | { t: 'un'; op: '-' | '!' | '~'; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node }
  | { t: 'ter'; c: Node; a: Node; b: Node }
  | { t: 'call'; name: string; args: Node[]; pos: number };

export class RuleSyntaxError extends SyntaxError {
  constructor(message: string, readonly pos: number) {
    super(message);
    this.name = 'RuleSyntaxError';
  }
}

const LEVELS: string[][] = [
  ['||'], ['&&'], ['|'], ['^'], ['&'],
  ['==', '!='], ['<', '<=', '>', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%'],
];
const OPS = [...LEVELS.flat()].sort((a, b) => b.length - a.length); // от длинных к коротким
const FUNCS = new Set(['min', 'max', 'abs', 'mod', 'if']);

class Parser {
  private i = 0;
  private depth = 0;
  constructor(private readonly src: string) {}

  private err(msg: string, pos = this.i): never {
    throw new RuleSyntaxError(`${msg} (на позиции ${pos})`, pos);
  }

  private ws(): void {
    while (this.i < this.src.length && /\s/.test(this.src[this.i])) this.i++;
  }

  private eat(tok: string): boolean {
    this.ws();
    if (this.src.startsWith(tok, this.i)) { this.i += tok.length; return true; }
    return false;
  }

  // оператор текущего уровня; более длинный оператор чужого уровня не съедаем
  private opOf(words: readonly string[]): string | null {
    this.ws();
    const op = OPS.find(o => this.src.startsWith(o, this.i));
    if (op === undefined || !words.includes(op)) return null;
    this.i += op.length;
    return op;
  }

  private nest<T>(f: () => T): T {
    if (++this.depth > 64) this.err('Превышен лимит глубины вложенности (64)');
    try { return f(); } finally { this.depth--; }
  }

  expr(): Node {
    const c = this.bin(0);
    if (this.eat('?')) { // тернарный, правоассоциативный
      const a = this.nest(() => this.expr());
      if (!this.eat(':')) this.err('Ожидается «:» в тернарном операторе');
      const b = this.nest(() => this.expr());
      return { t: 'ter', c, a, b };
    }
    return c;
  }

  private bin(lv: number): Node {
    const operand = () => (lv + 1 < LEVELS.length ? this.bin(lv + 1) : this.unary());
    let left = operand();
    for (;;) {
      const op = this.opOf(LEVELS[lv]);
      if (op === null) return left;
      left = { t: 'bin', op, a: left, b: this.nest(operand) };
    }
  }

  private unary(): Node {
    this.ws();
    const ch = this.src[this.i];
    if (ch === '-' || ch === '~' || (ch === '!' && this.src[this.i + 1] !== '=')) {
      this.i++;
      return { t: 'un', op: ch, a: this.nest(() => this.unary()) };
    }
    return this.primary();
  }

  private primary(): Node {
    this.ws();
    const pos = this.i, ch = this.src[this.i];
    if (ch === undefined) this.err('Неожиданный конец формулы', pos);
    if (ch === '(') {
      this.i++;
      const e = this.nest(() => this.expr());
      if (!this.eat(')')) this.err('Ожидается «)»');
      return e;
    }
    if (/[0-9]/.test(ch)) {
      let j = this.i;
      while (j < this.src.length && /[0-9]/.test(this.src[j])) j++;
      const v = Number(this.src.slice(this.i, j));
      this.i = j;
      return { t: 'num', v };
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = this.i;
      while (j < this.src.length && /[A-Za-z0-9_]/.test(this.src[j])) j++;
      const name = this.src.slice(this.i, j);
      this.i = j;
      if (!this.eat('(')) return { t: 'var', name, pos };
      const args: Node[] = [];
      if (!this.eat(')')) {
        do args.push(this.nest(() => this.expr()));
        while (this.eat(','));
        if (!this.eat(')')) this.err('Ожидается «)» после аргументов');
      }
      return { t: 'call', name, args, pos };
    }
    return this.err(`Неожидаемый символ «${ch}»`, pos);
  }

  finish(): void {
    this.ws();
    if (this.i < this.src.length) this.err(`Неожидаемый символ «${this.src[this.i]}»`);
  }
}

export function parseRule(src: string): Node {
  if (src.length > 2000) throw new RuleSyntaxError('Формула длиннее 2000 символов', 2000);
  const p = new Parser(src);
  const node = p.expr();
  p.finish();
  return node;
}

export function evalNode(node: Node, env: Record<string, number>): number {
  switch (node.t) {
    case 'num': return node.v;
    case 'var': {
      // исправлено основным: только собственные поля env (не constructor, toString…)
      const v = Object.prototype.hasOwnProperty.call(env, node.name) ? env[node.name] : undefined;
      if (typeof v !== 'number') throw new RuleSyntaxError(`Неизвестная переменная «${node.name}»`, node.pos);
      return v;
    }
    case 'un': {
      const a = evalNode(node.a, env);
      return node.op === '-' ? -a : node.op === '~' ? ~a : a === 0 ? 1 : 0;
    }
    case 'ter': return evalNode(node.c, env) !== 0 ? evalNode(node.a, env) : evalNode(node.b, env);
    case 'bin': return evalBin(node.op, node.a, node.b, env);
    case 'call': return evalCall(node.name, node.args, node.pos, env);
  }
}

function evalBin(op: string, an: Node, bn: Node, env: Record<string, number>): number {
  // && и || короткозамкнуты, результат 1/0
  if (op === '&&') return evalNode(an, env) === 0 ? 0 : evalNode(bn, env) !== 0 ? 1 : 0;
  if (op === '||') return evalNode(an, env) !== 0 ? 1 : evalNode(bn, env) !== 0 ? 1 : 0;
  const a = evalNode(an, env), b = evalNode(bn, env);
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': if (b === 0) throw new Error('Деление на ноль'); return Math.trunc(a / b);
    case '%': return imod(a, b);
    case '<<': return a << b;
    case '>>': return a >> b;
    case '<': return a < b ? 1 : 0;
    case '<=': return a <= b ? 1 : 0;
    case '>': return a > b ? 1 : 0;
    case '>=': return a >= b ? 1 : 0;
    case '==': return a === b ? 1 : 0;
    case '!=': return a !== b ? 1 : 0;
    case '&': return a & b;
    case '^': return a ^ b;
    default: return a | b;
  }
}

// неотрицательный остаток по модулю |b|
function imod(a: number, b: number): number {
  if (b === 0) throw new Error('Остаток от деления на ноль');
  const m = Math.abs(b);
  return ((a % m) + m) % m;
}

function evalCall(name: string, args: Node[], pos: number, env: Record<string, number>): number {
  const need = (m: number) => {
    if (args.length !== m) throw new RuleSyntaxError(`${name}: ожидается ${m} аргумент(ов)`, pos);
  };
  if (name === 'if') { // ветви ленивые, как у ?:
    need(3);
    return evalNode(args[0], env) !== 0 ? evalNode(args[1], env) : evalNode(args[2], env);
  }
  if (!FUNCS.has(name)) throw new RuleSyntaxError(`Неизвестная функция «${name}»`, pos);
  const v = args.map(a => evalNode(a, env));
  if (name === 'abs') { need(1); return Math.abs(v[0]); }
  if (name === 'mod') { need(2); if (v[1] === 0) throw new Error('mod: деление на ноль'); return imod(v[0], v[1]); }
  if (v.length === 0) throw new RuleSyntaxError(`${name}: нужен хотя бы один аргумент`, pos);
  return name === 'min' ? Math.min(...v) : Math.max(...v);
}

function allowedVars(n: number): Set<string> {
  const s = new Set<string>(['sum', 'count1', 'k', 'n']);
  for (let i = 0; i < n; i++) s.add('s' + i);
  if (n === 3) { s.add('l'); s.add('c'); s.add('r'); }
  return s;
}

function checkNames(node: Node, vars: Set<string>): void {
  if (node.t === 'var') {
    if (!vars.has(node.name)) throw new RuleSyntaxError(`Неизвестная переменная «${node.name}»`, node.pos);
  } else if (node.t === 'call') {
    if (!FUNCS.has(node.name)) throw new RuleSyntaxError(`Неизвестная функция «${node.name}»`, node.pos);
    node.args.forEach(a => checkNames(a, vars));
  } else if (node.t === 'un') checkNames(node.a, vars);
  else if (node.t === 'bin') { checkNames(node.a, vars); checkNames(node.b, vars); }
  else if (node.t === 'ter') { checkNames(node.c, vars); checkNames(node.a, vars); checkNames(node.b, vars); }
}

export function compileRule(src: string, k: number, n: number): CARule {
  if (!(Number.isInteger(n) && n >= 1 && n <= 9 && n % 2 === 1))
    throw new RangeError('n должно быть целым нечётным числом в диапазоне 1..9');
  if (!(Number.isInteger(k) && k >= 2 && k <= 36))
    throw new RangeError('k должно быть целым числом в диапазоне 2..36');
  const size = k ** n;
  if (size > 2 ** 20) throw new RangeError(`k^n = ${size} превышает лимит 2^20`);
  const node = parseRule(src);
  checkNames(node, allowedVars(n)); // имена проверяем до любых вычислений
  const pow = Array.from({ length: n }, (_, i) => k ** (n - 1 - i));
  const env: Record<string, number> = { k, n };
  const table: number[] = [];
  for (let p = 0; p < size; p++) {
    let sum = 0, count1 = 0;
    for (let i = 0; i < n; i++) { // p = sum(s_i*k^(n-1-i)), most significant cell on the left
      const d = Math.floor(p / pow[i]) % k;
      env['s' + i] = d;
      sum += d;
      if (d === 1) count1++;
    }
    env.sum = sum;
    env.count1 = count1;
    if (n === 3) { env.l = env.s0; env.c = env.s1; env.r = env.s2; }
    const f = evalNode(node, env);
    if (!Number.isSafeInteger(f)) throw new RangeError(`Формула дала ${f} на окне ${p}: вне точных целых`); // добавлено основным
    table.push(((f % k) + k) % k);
  }
  return { k, n, D: 1, mode: 'local', table };
}

export function ruleToFormula(rule: CARule): string {
  if (rule.k !== 2 || rule.n !== 3) throw new RangeError('ruleToFormula поддерживает только k=2, n=3');
  const terms: string[] = [];
  for (let p = 0; p < 8; p++) {
    if (rule.table[p] !== 1) continue;
    // p = 4l + 2c + r
    terms.push([(p >> 2 & 1) ? 'l' : '!l', (p >> 1 & 1) ? 'c' : '!c', (p & 1) ? 'r' : '!r'].join('&'));
  }
  return terms.length === 0 ? '0' : terms.length === 8 ? '1' : terms.join('|');
}
