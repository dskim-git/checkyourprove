// 식 검사기 (로드맵 5-3, 2026-11-29 사용자 요청): 학생이 쓴 계산·전개와 짝수·홀수 정의가 맞는지 규칙으로 확인한다.
// AI 판단과 별개로 늘 돌리며(더미 점검과 서버의 실제 AI 점검 모두), 여기서 걸리면 그 단계는 통과시키지 않는다.
// - 계산: 등식 A = B = C를 다항식으로 전개해 이웃한 두 변이 같은지 본다. 앞에서 정한 문자(a = 2m+1 등)는 넣어서 본다.
//   서로 다른 문자 사이의 관계식(귀류법의 p² = 2q², 2m = 2n+1 같은 조건)은 계산 실수로 보지 않는다(두 변의 문자가 같을 때만 본다).
// - 정의: "짝수 a", "a는 홀수"처럼 정한 성질과 a = (식)의 꼴(2×정수, 2×정수+1)이 맞는지 본다.
// 철자·띄어쓰기는 보지 않는다. 브라우저 전용 기능을 쓰지 않는다(서버 함수도 씀).

// ── 다항식(정수 문자, 유리수 계수) ──
// Map<단항식 열쇠, 계수>. 열쇠는 'm1n2'처럼 문자와 지수(문자 순), 상수항은 ''.
const keyOf = (powers) => Object.keys(powers).sort().filter((v) => powers[v]).map((v) => `${v}${powers[v]}`).join('');
const powersOf = (key) => Object.fromEntries([...key.matchAll(/([a-z])(\d+)/g)].map(([, v, e]) => [v, Number(e)]));
const EPS = 1e-9;
function clean(p) {
  const out = new Map();
  p.forEach((c, k) => { if (Math.abs(c) > EPS) out.set(k, c); });
  return out;
}
const constPoly = (c) => clean(new Map([['', c]]));
const varPoly = (v) => new Map([[`${v}1`, 1]]);
function add(a, b, sign = 1) {
  const out = new Map(a);
  b.forEach((c, k) => out.set(k, (out.get(k) ?? 0) + sign * c));
  return clean(out);
}
function mul(a, b) {
  const out = new Map();
  a.forEach((ca, ka) => b.forEach((cb, kb) => {
    const p = powersOf(ka);
    Object.entries(powersOf(kb)).forEach(([v, e]) => { p[v] = (p[v] ?? 0) + e; });
    const k = keyOf(p);
    out.set(k, (out.get(k) ?? 0) + ca * cb);
  }));
  return clean(out);
}
function pow(a, n) {
  let out = constPoly(1);
  for (let i = 0; i < n; i += 1) out = mul(out, a);
  return out;
}
const isConst = (p) => [...p.keys()].every((k) => k === '');
const constOf = (p) => p.get('') ?? 0;
const varsOf = (p) => new Set([...p.keys()].flatMap((k) => Object.keys(powersOf(k))));
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

const SUP = { 2: '²', 3: '³' };
const fmtNum = (c) => (Number.isInteger(c) ? String(c) : String(Math.round(c * 1000) / 1000));
/** 다항식을 사람이 읽는 글로: 차수 높은 항부터 */
export function formatPoly(p) {
  if (!p.size) return '0';
  const terms = [...p.entries()].sort(([ka], [kb]) => {
    const da = Object.values(powersOf(ka)).reduce((s, e) => s + e, 0);
    const db = Object.values(powersOf(kb)).reduce((s, e) => s + e, 0);
    return db - da || ka.localeCompare(kb);
  });
  return terms.map(([k, c], i) => {
    const vars = Object.entries(powersOf(k)).map(([v, e]) => `${v}${e > 1 ? SUP[e] ?? `^${e}` : ''}`).join('');
    const abs = Math.abs(c);
    const body = vars ? `${abs === 1 ? '' : fmtNum(abs)}${vars}` : fmtNum(abs);
    if (i === 0) return `${c < 0 ? '-' : ''}${body}`;
    return `${c < 0 ? '-' : '+'}${body}`;
  }).join('');
}

// ── 식 읽기 ──
function normalize(text) {
  return String(text ?? '')
    .replace(/[×·∙]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-')
    .replace(/²/g, '^2').replace(/³/g, '^3')
    .replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/＝/g, '=').replace(/＋/g, '+');
}

/** 식 하나를 다항식으로. 읽을 수 없으면 null */
export function parseExpr(src) {
  const s = src.replace(/\s+/g, '');
  if (!s || /[a-z]{3,}/i.test(s)) return null; // sqrt, mod 같은 낱말은 다루지 않는다
  let i = 0;
  const peek = () => s[i];
  function primary() {
    const ch = peek();
    if (ch === '(') {
      i += 1;
      const e = expr();
      if (peek() !== ')') throw new Error('paren');
      i += 1;
      return e;
    }
    if (/[0-9]/.test(ch ?? '')) {
      let j = i;
      while (/[0-9.]/.test(s[j] ?? '')) j += 1;
      const n = Number(s.slice(i, j));
      if (!Number.isFinite(n)) throw new Error('num');
      i = j;
      return constPoly(n);
    }
    if (/[a-zA-Z]/.test(ch ?? '')) {
      i += 1;
      return varPoly(ch.toLowerCase());
    }
    throw new Error('primary');
  }
  function power() {
    const base = primary();
    if (peek() === '^') {
      i += 1;
      let j = i;
      while (/[0-9]/.test(s[j] ?? '')) j += 1;
      const n = Number(s.slice(i, j));
      if (!(n >= 0 && n <= 12) || j === i) throw new Error('exp');
      i = j;
      return pow(base, n);
    }
    return base;
  }
  function unary() {
    if (peek() === '-') {
      i += 1;
      return mul(constPoly(-1), unary());
    }
    if (peek() === '+') {
      i += 1;
      return unary();
    }
    return power();
  }
  function term() {
    let left = unary();
    for (;;) {
      const ch = peek();
      if (ch === '*') {
        i += 1;
        left = mul(left, unary());
      } else if (ch === '/') {
        i += 1;
        const right = unary();
        if (!isConst(right) || Math.abs(constOf(right)) < EPS) throw new Error('div');
        left = mul(left, constPoly(1 / constOf(right)));
      } else if (ch === '(' || /[a-zA-Z0-9]/.test(ch ?? '')) {
        left = mul(left, power()); // 2m, 2(m+n), (a)(b), m2 같은 곱
      } else return left;
    }
  }
  function expr() {
    let left = term();
    for (;;) {
      const ch = peek();
      if (ch === '+') { i += 1; left = add(left, term()); } else if (ch === '-') { i += 1; left = add(left, term(), -1); } else return left;
    }
  }
  try {
    const p = expr();
    return i === s.length ? p : null;
  } catch {
    return null;
  }
}

/** 글에서 등식 줄을 찾는다: { parts: [원문], at: 위치 } */
function equationChains(text) {
  // (k는 정수)처럼 한글이 든 괄호는 지운다(같은 길이의 빈칸으로 바꿔 위치를 지킨다)
  // 숫자 사이가 아닌 마침표는 문장의 끝이다("…= 2(m+n)+1. m, n이 정수…"에서 다음 문장의 m을 식에 붙이지 않게)
  const t = normalize(text).replace(/\([^()]*[가-힣][^()]*\)/g, (m) => ' '.repeat(m.length)).replace(/\.(?!\d)|。/g, ';');
  const chains = [];
  const re = /[^가-힣,;:\n]+/g;
  let m;
  let lastEnd = -1;
  while ((m = re.exec(t))) {
    let seg = m[0];
    const lead = seg.length - seg.trimStart().length;
    seg = seg.trim().replace(/[.。]+$/, '');
    if (!seg.includes('=')) continue;
    if (!/^[0-9a-zA-Z+\-*/^().\s=]+$/.test(seg)) continue; // √, ≠, <, | 등이 있으면 다루지 않는다
    const at = m.index + lead;
    // 줄이 "="로 시작하면 바로 앞 등식에 이어 쓴 것(줄바꿈 전개)
    if (seg.startsWith('=') && chains.length && /^[\s\n]*$/.test(t.slice(lastEnd, at))) {
      chains.at(-1).parts.push(...seg.slice(1).split('='));
    } else {
      // "(우변) = 1² = 2"처럼 한글 괄호를 지워 "="로 시작하면 앞의 빈 변을 뺀다
      const parts = seg.split('=');
      if (!parts[0].trim()) parts.shift();
      chains.push({ parts, at });
    }
    lastEnd = m.index + m[0].length;
  }
  return chains.map(trimChain).filter((c) => c.parts.length >= 2 && c.parts.every((p) => p.trim()));
}

// 연산 기호 없이 공백으로만 떨어진 두 식("…+1 m, n이 정수")은 다른 식이다: 첫 변은 뒤쪽만, 끝 변은 앞쪽만 읽고, 가운데 변에 있으면 읽지 않는다
const GAP = /([0-9a-zA-Z)])\s+(?=[0-9a-zA-Z(])/g;
function trimChain(chain) {
  const parts = [...chain.parts];
  const last = parts.length - 1;
  parts.forEach((p, k) => {
    const gaps = [...p.trim().matchAll(GAP)];
    if (!gaps.length) return;
    const t = p.trim();
    if (k === 0) {
      const g = gaps.at(-1);
      parts[k] = t.slice(g.index + g[0].length);
    } else if (k === last) {
      const g = gaps[0];
      parts[k] = t.slice(0, g.index + g[1].length);
    } else parts[k] = '\u0000'; // 읽지 않음(parseExpr가 null)
  });
  return { ...chain, parts };
}

const LONE_VAR = /^\s*([a-zA-Z])\s*$/;

/** 정한 문자 넣기(a → 2m+1). 두 번까지 거듭 넣는다 */
function substitute(p, defs) {
  let cur = p;
  for (let round = 0; round < 3; round += 1) {
    let changed = false;
    let next = new Map();
    cur.forEach((c, k) => {
      let term = constPoly(c);
      Object.entries(powersOf(k)).forEach(([v, e]) => {
        if (defs.has(v)) { changed = true; term = mul(term, pow(defs.get(v), e)); } else term = mul(term, pow(varPoly(v), e));
      });
      next = add(next, term);
    });
    cur = next;
    if (!changed) break;
  }
  return cur;
}

// ── 짝수·홀수 정의 ──
function parityDecls(text) {
  const t = normalize(text);
  const out = [];
  for (const m of t.matchAll(/(짝수|홀수)\s*([a-z])(?![a-z0-9^(])/g)) out.push({ v: m[2], parity: m[1] === '짝수' ? 0 : 1, at: m.index });
  for (const m of t.matchAll(/(?<![a-z0-9+\-*/^)])([a-z])\s*(?:은|는|이|가|을|를)\s*(?:모두\s*|각각\s*)?(짝수|홀수)/g)) out.push({ v: m[1], parity: m[2] === '짝수' ? 0 : 1, at: m.index });
  return out.sort((a, b) => a.at - b.at);
}
/** 정수 문자에 0·1을 넣어 본 짝홀: 0 짝수, 1 홀수, null 정해지지 않음 */
function parityOf(p) {
  const vars = [...varsOf(p)];
  if (vars.length > 6) return null;
  if ([...p.values()].some((c) => !Number.isInteger(c))) return null;
  let seen = null;
  for (let mask = 0; mask < 2 ** vars.length; mask += 1) {
    let sum = 0;
    p.forEach((c, k) => {
      const pw = powersOf(k);
      const val = Object.entries(pw).reduce((acc, [v, e]) => acc * ((mask >> vars.indexOf(v)) & 1) ** e, 1);
      sum += c * val;
    });
    const r = ((sum % 2) + 2) % 2;
    if (seen === null) seen = r;
    else if (seen !== r) return null;
  }
  return seen;
}

const gcdOf = (list) => list.reduce((a, b) => { let x = Math.abs(a); let y = Math.abs(b); while (y) [x, y] = [y, x % y]; return x; }, 0);

/** 두 변이 같은 수로 묶이는데 숫자 항만 틀렸을 때: "2로 묶으면 괄호 안의 숫자 항은 1" */
function commonFactorHint(left, right) {
  const all = [...left.values(), ...right.values()];
  if (all.some((c) => !Number.isInteger(c))) return '';
  const g = gcdOf(all);
  if (g < 2) return '';
  return `괄호를 묶을 때 숫자 항을 다시 확인해 보세요. ${formatPoly(left)}을(를) ${g}로 묶으면 괄호 안의 숫자 항은 ${fmtNum(constOf(left) / g)}이에요.`;
}

/** 오른쪽처럼 공약수로 묶은 꼴을 왼쪽에 맞춰 보여 준다: 2m+2n+1 → 2(m+n)+1 */
function groupedHint(left, right) {
  const coeffs = [...right.values()];
  if (!coeffs.length || coeffs.some((c) => !Number.isInteger(c))) return '';
  const g = gcdOf(coeffs);
  if (g < 2) return '';
  const nonConst = new Map([...left].filter(([k]) => k !== ''));
  if (![...nonConst.values()].every((c) => Number.isInteger(c) && c % g === 0)) return '';
  const c = constOf(left);
  const q = Math.floor(c / g);
  const r = c - q * g;
  if (r === 0) return '';
  const inner = add(mul(nonConst, constPoly(1 / g)), constPoly(q));
  return `${formatPoly(left)}을(를) ${g}로 묶으면 ${g}(${formatPoly(inner)})+${r} 꼴이 돼요. ${g}로 묶이지 않는 ${r}이(가) 남으니 ${g}(…) 꼴로 쓸 수 없어요.`;
}

const squash = (t) => normalize(t).replace(/\s+/g, '');
/** 문제가 있는 식이 들어 있는 문장의 번호(없으면 -1) */
export function issueSentence(sentences, issue) {
  const head = squash(issue.snippet ?? '').slice(0, 8);
  return head ? sentences.findIndex((s) => squash(s).includes(head)) : -1;
}
/** 학생에게 보일 한 줄: 무엇이 틀렸는지 + 어떻게 고칠지 */
export const issueLine = (issue) => `${issue.text} ${issue.fix}`;

/**
 * @param {string} text 점검할 글(학생이 쓴 이 단계 또는 증명 전체)
 * @param {{ previous?: string[] }} options 앞 단계 글(정한 문자를 가져온다)
 * @returns {{ issues: { kind: 'calc'|'parity', text: string, fix: string, at: number }[] }}
 */
export function checkMath(text, { previous = [] } = {}) {
  const defs = new Map();
  const declsBefore = [];
  // 앞 단계에서 정한 문자와 성질
  previous.forEach((prev) => {
    equationChains(prev).forEach(({ parts }) => {
      const lone = parts[0].match(LONE_VAR);
      const rhs = lone ? parseExpr(normalize(parts[1])) : null;
      if (lone && rhs && !varsOf(rhs).has(lone[1].toLowerCase())) defs.set(lone[1].toLowerCase(), rhs);
    });
    declsBefore.push(...parityDecls(prev).map((d) => ({ ...d, at: -1 })));
  });
  const decls = [...declsBefore, ...parityDecls(text)];
  const issues = [];
  equationChains(text).forEach(({ parts, at }) => {
    const polys = parts.map((p) => parseExpr(normalize(p)));
    // 정의: 'a = 식' (첫 변이 문자 하나)
    const lone = parts[0].match(LONE_VAR);
    if (lone && polys[1]) {
      const v = lone[1].toLowerCase();
      if (!varsOf(polys[1]).has(v)) {
        const decl = [...decls].filter((d) => d.v === v && d.at < at).at(-1);
        const par = parityOf(polys[1]);
        if (decl && par !== null && par !== decl.parity) {
          const expr = formatPoly(polys[1]);
          const letter = [...varsOf(polys[1])][0] ?? 'k';
          const snippet = `${v}=${parts[1].trim()}`;
          issues.push(decl.parity === 0
            ? { kind: 'parity', at, snippet, text: `${v}을(를) 짝수라고 했는데 ${v}=${expr}은(는) 홀수의 꼴(2×(정수)+1)이에요.`, fix: `짝수는 2×(정수) 꼴이에요. ${v}=2${letter}처럼 나타내 보세요(${letter}은(는) 정수).` }
            : { kind: 'parity', at, snippet, text: `${v}을(를) 홀수라고 했는데 ${v}=${expr}은(는) 짝수의 꼴(2×(정수))이에요.`, fix: `홀수는 2×(정수)+1 꼴이에요. ${v}=2${letter}+1처럼 나타내 보세요(${letter}은(는) 정수).` });
        }
        defs.set(v, polys[1]);
      }
    }
    for (let k = lone ? 1 : 0; k < parts.length - 1; k += 1) {
      const a = polys[k];
      const b = polys[k + 1];
      if (!a || !b) continue;
      const L = substitute(a, defs);
      const R = substitute(b, defs);
      const diff = add(L, R, -1);
      if (!diff.size) continue;
      const vl = varsOf(L);
      // 숫자끼리의 등식은 한쪽에 계산(+, -, ×, ÷, 거듭제곱, 괄호)이 있을 때만 본다("1² = 2"는 보고, 귀류법의 "0 = 1"은 보지 않는다)
      const computed = /[-+*/^()]/.test(normalize(parts[k]).trim().replace(/^-/, '')) || /[-+*/^()]/.test(normalize(parts[k + 1]).trim().replace(/^-/, ''));
      if (!vl.size && !varsOf(R).size) {
        if (!computed) continue;
      } else if (!vl.size || !sameSet(vl, varsOf(R))) continue; // 문자가 다르면 관계식(조건)일 수 있어 보지 않는다
      const lRaw = parts[k].trim();
      const rRaw = parts[k + 1].trim();
      const shownL = formatPoly(L);
      const shownR = formatPoly(R);
      const asShown = (raw, shown) => squash(raw).replace(/\^2/g, '²').replace(/\^3/g, '³') === shown;
      const sideL = asShown(lRaw, shownL) ? `왼쪽은 ${shownL}` : `${lRaw}을(를) 전개해 정리하면 ${shownL}`;
      const sideR = asShown(rRaw, shownR) ? `오른쪽은 ${shownR}` : `${rRaw}을(를) 전개하면 ${shownR}`;
      const both = `${sideL}, ${sideR}(이)라서 서로 같지 않아요.`;
      const fix = isConst(diff)
        ? (commonFactorHint(L, R) || groupedHint(L, R) || `두 식은 숫자만 있는 항이 ${fmtNum(Math.abs(constOf(diff)))}만큼 달라요. 괄호를 풀거나 묶을 때 숫자 항을 다시 확인해 보세요.`)
        : `두 식의 차이는 ${formatPoly(diff)}예요. 이 항이 나오는 곱셈이나 전개를 한 줄씩 다시 해 보세요.`;
      issues.push({ kind: 'calc', at, snippet: `${lRaw}=${rRaw}`, text: `"${lRaw} = ${rRaw}"가 성립하지 않아요. ${both}`, fix });
    }
  });
  return { issues };
}
