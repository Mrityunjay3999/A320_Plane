// SPDX-License-Identifier: GPL-3.0-only
// Minimal evaluator for the MSFS RPN subset used by FBW's model-behaviour XML
// light expressions, so FBW's own conditions can be evaluated verbatim.
// Supports: (L:VAR[, unit]) (A:VAR[:idx][, unit]) (E:ABSOLUTE TIME, seconds) numbers,
// ! and or not == != > < >= <= + - * / % min max, if{ } els{ }.
// XML entities (&gt; &lt; &amp;) are decoded first.

export type Resolver = (name: string) => number;

/** Map an MSFS variable reference to the trainer's variable name. */
export function mapVarName(ref: string, aliases: Record<string, string> = {}): string {
  let r = ref.trim();
  const comma = r.indexOf(',');
  if (comma >= 0) r = r.slice(0, comma).trim();
  if (r.startsWith('L:')) {
    r = r.slice(2);
    if (r.startsWith('A32NX_')) r = r.slice(6);
    return aliases[r] ?? r;
  }
  if (r.startsWith('A:')) {
    r = r.slice(2);
    return aliases[r] ?? r;
  }
  if (r.startsWith('E:')) return '@' + r.slice(2);
  return aliases[r] ?? r;
}

type Tok = { k: 'num'; v: number } | { k: 'var'; v: string } | { k: 'op'; v: string };

export function tokenize(code: string, aliases: Record<string, string> = {}): Tok[] {
  const s = code.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '(') {
      const j = s.indexOf(')', i);
      if (j < 0) throw new Error(`unclosed ( in ${code}`);
      const inner = s.slice(i + 1, j);
      if (inner.startsWith('>')) throw new Error(`assignment not allowed in light expression: ${code}`);
      out.push({ k: 'var', v: mapVarName(inner, aliases) });
      i = j + 1;
      continue;
    }
    let j = i;
    while (j < s.length && !/\s/.test(s[j]) && s[j] !== '(') j++;
    const w = s.slice(i, j);
    i = j;
    if (/^-?\d+(\.\d+)?$/.test(w)) out.push({ k: 'num', v: parseFloat(w) });
    else out.push({ k: 'op', v: w });
  }
  return out;
}

export function evalRpn(code: string, get: Resolver, aliases: Record<string, string> = {}): number {
  const toks = tokenize(code, aliases);
  const st: number[] = [];
  const pop = () => st.pop() ?? 0;
  const b = (x: boolean) => (x ? 1 : 0);
  // Simple structured if{ ... } els{ ... } support.
  const run = (from: number, to: number): void => {
    let i = from;
    while (i < to) {
      const t = toks[i];
      if (t.k === 'num') st.push(t.v);
      else if (t.k === 'var') st.push(get(t.v));
      else {
        const o = t.v;
        if (o === 'if{') {
          const cond = pop();
          const [end, elsStart, elsEnd] = findBlock(i);
          if (cond) run(i + 1, end);
          else if (elsStart >= 0) run(elsStart + 1, elsEnd);
          i = elsStart >= 0 ? elsEnd + 1 : end + 1;
          continue;
        }
        const y = o === '!' || o === 'not' ? 0 : pop();
        const x = pop();
        switch (o) {
          case '!': case 'not': st.push(b(!x)); break;
          case 'and': case '&&': st.push(b(!!x && !!y)); break;
          case 'or': case '||': st.push(b(!!x || !!y)); break;
          case '==': st.push(b(x === y)); break;
          case '!=': st.push(b(x !== y)); break;
          case '>': st.push(b(x > y)); break;
          case '<': st.push(b(x < y)); break;
          case '>=': st.push(b(x >= y)); break;
          case '<=': st.push(b(x <= y)); break;
          case '+': st.push(x + y); break;
          case '-': st.push(x - y); break;
          case '*': st.push(x * y); break;
          case '/': st.push(y === 0 ? 0 : x / y); break;
          case '%': st.push(y === 0 ? 0 : x % y); break;
          case 'min': st.push(Math.min(x, y)); break;
          case 'max': st.push(Math.max(x, y)); break;
          default: throw new Error(`unsupported RPN op '${o}' in ${code}`);
        }
      }
      i++;
    }
  };
  const findBlock = (ifIdx: number): [number, number, number] => {
    let depth = 0;
    let end = -1;
    for (let k = ifIdx + 1; k < toks.length; k++) {
      const t = toks[k];
      if (t.k !== 'op') continue;
      if (t.v === 'if{' || t.v === 'els{') depth++;
      else if (t.v === '}') {
        if (depth === 0) { end = k; break; }
        depth--;
      }
    }
    if (end < 0) throw new Error('unbalanced if{');
    const next = toks[end + 1];
    if (next && next.k === 'op' && next.v === 'els{') {
      let d = 0;
      for (let k = end + 2; k < toks.length; k++) {
        const t = toks[k];
        if (t.k !== 'op') continue;
        if (t.v === 'if{' || t.v === 'els{') d++;
        else if (t.v === '}') { if (d === 0) return [end, end + 1, k]; d--; }
      }
      throw new Error('unbalanced els{');
    }
    return [end, -1, -1];
  };
  run(0, toks.length);
  return st.length ? st[st.length - 1] : 0;
}

/** Variables referenced by an expression (for subscriptions). */
export function rpnVars(code: string, aliases: Record<string, string> = {}): string[] {
  return tokenize(code, aliases).filter((t): t is { k: 'var'; v: string } => t.k === 'var').map((t) => t.v);
}
