// 연구 결과 대시보드 부품 (2026-12-04 사용자 요청: 연구 분석 탭들이 함께 쓴다)
// 차례: 핵심 결과(큰 숫자와 한 문장) → 짧은 발견 카드 → 질문마다 카드(제목은 질문, 바로 아래에 답) → 표 → 용어 설명(접힘)
// 차트 규칙: 가로축은 자료에 맞춰 좁히고 그 사실을 적는다, 값은 점 옆에 바로 쓴다, 색만으로 뜻을 나누지 않는다(모양·글 함께),
// 모든 표시는 마우스·키보드 초점에 설명(data-tip)이 뜨고 같은 값을 표로도 볼 수 있다. 말풍선은 ui/charts.js의 bindChartTips가 맡는다.

import { escapeHtml } from './dom.js';

const num = (v, d = 2) => (v == null ? '–' : Number(v).toFixed(d));
export const signedNum = (v, d = 2) => (v == null ? '–' : `${Number(v.toFixed(d)) > 0 ? '+' : Number(v.toFixed(d)) < 0 ? '−' : '±'}${Math.abs(v).toFixed(d)}`);
export const percentText = (v) => (v == null ? '–' : `${Math.round(v * 100)}%`);
/** 받침에 따라 조사 고르기. pair: ['은', '는']처럼 [받침 있음, 없음] */
export const josa = (word, [a, b]) => {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b;
};

/**
 * 자료에 맞는 가로축. values를 모두 담고 양쪽에 pad(폭에 대한 비율)를 두며, 눈금이 6칸 안팎이 되게 간격을 고른다.
 * zero: 0을 반드시 넣음, floor/ceil: 척도의 끝(넘지 않음)
 */
export function niceAxis(values, { pad = 0.08, zero = false, floor = -Infinity, ceil = Infinity, minSpan = 0.2 } = {}) {
  const v = [...values.filter((x) => x != null && Number.isFinite(x)), ...(zero ? [0] : [])];
  let lo = v.length ? Math.min(...v) : 0;
  let hi = v.length ? Math.max(...v) : 1;
  if (hi - lo < minSpan) {
    const mid = (hi + lo) / 2;
    [lo, hi] = [mid - minSpan / 2, mid + minSpan / 2];
  }
  const gap = (hi - lo) * pad;
  [lo, hi] = [lo - gap, hi + gap];
  const step = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 25].find((s) => (hi - lo) / s <= 7) ?? 50;
  const snap = (x) => Math.round(x * 1000) / 1000;
  const min = Math.max(floor, snap(Math.floor(lo / step + 1e-9) * step));
  const max = Math.min(ceil, snap(Math.ceil(hi / step - 1e-9) * step));
  const ticks = [];
  for (let t = Math.ceil(min / step - 1e-9) * step; t <= max + 1e-9; t += step) ticks.push(snap(t));
  const digits = Number.isInteger(step) ? 0 : String(step).split('.')[1].length;
  return { min, max, ticks, digits };
}
const placer = ({ min, max }) => (v) => `${Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100))}%`;
const span = (at, a, b) => `left:${at(a)};width:calc(${at(b)} - ${at(a)})`;
const tipAttrs = (tip) => `tabindex="0" role="img" aria-label="${escapeHtml(tip)}" data-tip="${escapeHtml(tip)}"`;
const grid = (axis, at, zero = false) => axis.ticks.map((t) => `<span class="${zero && t === 0 ? 'dz-zero' : 'dz-grid'}" style="left:${at(t)}" aria-hidden="true"></span>`).join('');
const axisRow = (axis, at, cls, format) => `<div class="${cls} dz-axis" aria-hidden="true"><span></span><div class="dz-axis__ticks">${axis.ticks.map((t) => `<span style="left:${at(t)}">${format(t)}</span>`).join('')}</div><span></span></div>`;

/** 머리 있는 표. rows: [{ head: 글, cells: [HTML], strong }] — cells는 이미 안전한 HTML이어야 한다 */
export const dashTable = (head, rows, label) => `<div class="table-wrap" role="region" aria-label="${escapeHtml(label)}" tabindex="0"><table class="data-table data-table--compact dash-table">
  <thead><tr>${head.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => `<tr${r.strong ? ' class="is-strong"' : ''}><th scope="row">${escapeHtml(r.head)}</th>${r.cells.map((c) => `<td class="num">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
export const foldTable = (title, html) => `<details class="chart-table"><summary>${escapeHtml(title)}</summary>${html}</details>`;

const figure = ({ title, note, legend = '', body, table = '' }) => `<figure class="chart dz">
  <figcaption class="chart__head"><span class="chart__title">${escapeHtml(title)}</span>${legend}</figcaption>
  ${note ? `<p class="meta">${escapeHtml(note)}</p>` : ''}
  ${body}${table}
</figure>`;
const keys = (list) => `<ul class="chart-legend" aria-label="범례">${list.map(([cls, text]) => `<li><span class="${cls}" aria-hidden="true"></span>${escapeHtml(text)}</li>`).join('')}</ul>`;

/**
 * 사전 → 사후 아령 그래프. rows: [{ label, pre, post, strong }]
 * 점 옆에 값을 쓰고 오른쪽에 변화를 크게 쓴다. 가로축은 자료에 맞춰 좁힌다(척도 low~high 안에서).
 */
export function dumbbell({ title, note = '', rows, low = 1, high = 5, unit = '점', labels = ['사전', '사후'] }) {
  const axis = niceAxis(rows.flatMap((r) => [r.pre, r.post]), { pad: 0.22, floor: low, ceil: high, minSpan: 0.4 });
  const at = placer(axis);
  const zoom = axis.min > low || axis.max < high ? `차이가 잘 보이도록 가로축은 ${num(axis.min, axis.digits)}~${num(axis.max, axis.digits)}${unit} 구간만 확대했습니다(전체 척도는 ${low}~${high}${unit}).` : '';
  const body = `<div class="dumbbell">${rows.map((r) => {
    const up = r.post >= r.pre;
    const diff = r.post - r.pre;
    const tip = `${r.label}: ${labels[0]} ${num(r.pre)} → ${labels[1]} ${num(r.post)} (${signedNum(diff)})`;
    return `<div class="dumbbell__row${r.strong ? ' is-strong' : ''}">
      <span class="dz-label">${escapeHtml(r.label)}</span>
      <div class="dz-track dumbbell__track" ${tipAttrs(tip)}>
        ${grid(axis, at)}
        <span class="dumbbell__line${up ? '' : ' is-down'}" style="${span(at, Math.min(r.pre, r.post), Math.max(r.pre, r.post))}" aria-hidden="true"></span>
        <span class="mark mark--pre" style="left:${at(r.pre)}" aria-hidden="true"></span>
        <span class="mark mark--post" style="left:${at(r.post)}" aria-hidden="true"></span>
        <span class="dumbbell__value is-pre ${up ? 'is-before' : 'is-after'}" style="left:${at(r.pre)}" aria-hidden="true">${num(r.pre)}</span>
        <span class="dumbbell__value is-post ${up ? 'is-after' : 'is-before'}" style="left:${at(r.post)}" aria-hidden="true">${num(r.post)}</span>
      </div>
      <span class="dz-delta ${diff >= 0 ? 'is-up' : 'is-down'}">${signedNum(diff)}</span>
    </div>`;
  }).join('')}${axisRow(axis, at, 'dumbbell__row', (t) => num(t, axis.digits))}</div>`;
  return figure({
    title,
    note: [note, zoom].filter(Boolean).join(' '),
    legend: keys([['mark-key mark-key--pre', `${labels[0]}(빈 원)`], ['mark-key mark-key--post', `${labels[1]}(채운 원)`]]),
    body,
    table: foldTable('표로 보기', dashTable(['', labels[0], labels[1], '변화'], rows.map((r) => ({ head: r.label, cells: [num(r.pre), num(r.post), signedNum(r.post - r.pre)] })), title)),
  });
}

/**
 * 구간 그래프: 점은 값, 굵은 선은 95% 신뢰구간, 세로 굵은 선은 0. rows: [{ label, value, lo, hi, clear, strong }]
 * clear(구간이 0을 지나지 않음)는 채운 점과 진한 선, 아니면 빈 점과 흐린 선. 가로축은 구간에 맞춘다.
 */
export function forest({ title, note = '', rows, left = '← 내림', right = '오름 →', digits = 2, intervalName = '95% 신뢰구간', zeroName = '변화 없음' }) {
  const axis = niceAxis(rows.flatMap((r) => [r.lo, r.hi, r.value]), { pad: 0.06, zero: true, minSpan: 0.4 });
  const at = placer(axis);
  const body = `<div class="forest">
    <div class="forest__row forest__sides" aria-hidden="true"><span></span><div class="forest__side"><span>${escapeHtml(left)}</span><span>${escapeHtml(right)}</span></div><span></span></div>
    ${rows.map((r) => {
      const range = r.lo == null ? '' : `, ${intervalName} ${signedNum(r.lo, digits)} ~ ${signedNum(r.hi, digits)}`;
      const tip = `${r.label}: ${signedNum(r.value, digits)}${range}`;
      return `<div class="forest__row${r.strong ? ' is-strong' : ''}${r.clear ? ' is-clear' : ''}">
        <span class="dz-label">${escapeHtml(r.label)}${r.sub ? `<span class="dz-sub">${escapeHtml(r.sub)}</span>` : ''}</span>
        <div class="dz-track forest__track" ${tipAttrs(tip)}>
          ${grid(axis, at, true)}
          ${r.lo == null ? '' : `<span class="forest__line" style="${span(at, r.lo, r.hi)}" aria-hidden="true"></span>`}
          <span class="forest__dot" style="left:${at(r.value)}" aria-hidden="true"></span>
        </div>
        <span class="forest__text"><b>${signedNum(r.value, digits)}</b>${r.lo == null ? '' : `<span class="dz-sub">${signedNum(r.lo, digits)} ~ ${signedNum(r.hi, digits)}</span>`}</span>
      </div>`;
    }).join('')}${axisRow(axis, at, 'forest__row', (t) => (t === 0 ? '0' : signedNum(t, axis.digits)))}</div>`;
  return figure({
    title,
    note,
    legend: keys([['forest-key is-clear', '구간이 0을 지나지 않음'], ['forest-key', '구간이 0에 걸침'], ['forest-key forest-key--zero', `굵은 세로선: ${zeroName}(0)`]]),
    body,
    table: foldTable('표로 보기', dashTable(['', '값', intervalName], rows.map((r) => ({ head: r.label, cells: [signedNum(r.value, digits), r.lo == null ? '–' : `${signedNum(r.lo, digits)} ~ ${signedNum(r.hi, digits)}`] })), title)),
  });
}

/**
 * 100% 누적 막대 줄. levels: [{ label, mark(범례 칸의 글자), tone: 1~5 }], groups: [{ label, pill(HTML), rows: [{ label, shares, counts, value, sub }] }]
 * 칸이 넓으면 비율(%)을 칸 안에 쓴다. unit: 개수의 단위
 */
export function stackedBars({ title, note = '', levels, groups, unit = '개', extraHead = '', wide = false }) {
  const body = `<div class="likert${wide ? ' likert--wide' : ''}">${groups.map((g) => `<div class="likert__group">
      <div class="likert__head"><span class="likert__name">${escapeHtml(g.label)}</span>${g.pill ?? ''}</div>
      ${g.rows.map((r) => `<div class="likert__row">
        <span class="likert__when">${escapeHtml(r.label)}</span>
        <div class="likert__bar">${r.shares.map((share, i) => {
          if (!share) return '';
          const tip = `${g.label} ${r.label}, ${levels[i].label}: ${percentText(share)} (${r.counts[i]}${unit})`;
          return `<span class="likert__seg likert__seg--${levels[i].tone}" style="flex-grow:${share}" ${tipAttrs(tip)}>${share >= 0.09 ? `<span aria-hidden="true">${Math.round(share * 100)}</span>` : ''}</span>`;
        }).join('') || '<span class="likert__empty">자료 없음</span>'}</div>
        <span class="likert__agree"><b>${escapeHtml(r.value ?? '')}</b><span class="dz-sub">${escapeHtml(r.sub ?? '')}</span></span>
      </div>`).join('')}
    </div>`).join('')}</div>`;
  return figure({
    title,
    note,
    legend: `<ul class="chart-legend" aria-label="범례">${levels.map((l) => `<li><span class="likert-key likert__seg--${l.tone}" aria-hidden="true">${escapeHtml(l.mark ?? '')}</span>${escapeHtml(l.label)}</li>`).join('')}</ul>`,
    body,
    table: foldTable('표로 보기', dashTable(['', ...levels.map((l) => l.label), ...(extraHead ? [extraHead] : [])], groups.flatMap((g) => g.rows.map((r) => ({ head: `${g.label} ${r.label}`, cells: [...r.shares.map((share, i) => `${percentText(share)} (${r.counts[i]})`), ...(extraHead ? [escapeHtml(r.value ?? '')] : [])] }))), title)),
  });
}

export const LIKERT_LEVELS = ['전혀 그렇지 않다', '그렇지 않다', '보통이다', '그렇다', '매우 그렇다'];
/** 응답 분포(5점 척도). groups: [{ label, rows: [{ label, shares: [5], counts: [5], agree }], change }] — change: 긍정(4·5점) 비율의 변화(0~1 차이) */
export const likertBars = ({ title, note = '', groups }) => stackedBars({
  title,
  note,
  levels: LIKERT_LEVELS.map((label, i) => ({ label, mark: String(i + 1), tone: i + 1 })),
  extraHead: '4·5점',
  groups: groups.map((g) => ({
    label: g.label,
    pill: `<span class="dz-delta ${Math.round(g.change * 100) > 0 ? 'is-up' : Math.round(g.change * 100) < 0 ? 'is-down' : 'is-flat'}">긍정 ${signedNum(g.change * 100, 0)}%p</span>`,
    rows: g.rows.map((r) => ({ ...r, value: percentText(r.agree), sub: '4·5점' })),
  })),
});

/** 차시 계열: 색은 앱의 다른 점수 그래프와 같고 모양도 다르게(빈 원, 마름모, 채운 원) */
export const STAGE_KEYS = [
  { key: 1, label: '1차시 나의 증명', short: '1차시', cls: 'mine' },
  { key: 2, label: '2차시 AI의 증명', short: 'AI', cls: 'ai' },
  { key: 3, label: '3차시 최종 증명', short: '최종', cls: 'final' },
];
/**
 * 세 차시 비교: 행마다 차시별 줄 세 개에 점과 값을 놓고, 오른쪽에 3차시 − 1차시를 쓴다.
 * rows: [{ label, sub, values: { 1, 2, 3 }, strong }]. 가로축은 값에 맞춰 좁힌다(low~high 안에서).
 */
export function stageDots({ title, note = '', rows, low = 0, high = 10, unit = '점', digits = 1, deltaUnit = '', delta = true }) {
  const axis = niceAxis(rows.flatMap((r) => STAGE_KEYS.map((s) => r.values[s.key])), { pad: 0.12, floor: low, ceil: high, minSpan: (high - low) / 5 });
  const at = placer(axis);
  const zoom = axis.min > low || axis.max < high ? `차이가 잘 보이도록 가로축은 ${num(axis.min, axis.digits)}~${num(axis.max, axis.digits)}${unit} 구간만 확대했습니다(전체는 ${low}~${high}${unit}).` : '';
  const text = (v) => (v == null ? '–' : `${v.toFixed(digits)}${unit === '%' ? '%' : ''}`);
  const body = `<div class="stagedots${delta ? '' : ' stagedots--plain'}">${rows.map((r) => {
    const diff = r.values[1] == null || r.values[3] == null ? null : r.values[3] - r.values[1];
    const tip = `${r.label}: ${STAGE_KEYS.map((s) => `${s.label} ${text(r.values[s.key])}`).join(', ')}`;
    return `<div class="stagedots__row${r.strong ? ' is-strong' : ''}">
      <span class="dz-label">${escapeHtml(r.label)}${r.sub ? `<span class="dz-sub">${escapeHtml(r.sub)}</span>` : ''}</span>
      <div class="stagedots__lanes" ${tipAttrs(tip)}>${STAGE_KEYS.map((s) => `<div class="stagedots__lane" aria-hidden="true">
        <span class="stagedots__who">${s.short}</span>
        <div class="stagedots__track">${grid(axis, at)}${r.values[s.key] == null ? '<span class="stagedots__none">자료 없음</span>' : `<span class="stagedots__stem" style="width:${at(r.values[s.key])}"></span><span class="dot dot--${s.cls}" style="left:${at(r.values[s.key])}"></span><span class="stagedots__value" style="left:${at(r.values[s.key])}">${text(r.values[s.key])}</span>`}</div>
      </div>`).join('')}</div>
      ${delta ? `<span class="stagedots__delta"><span class="dz-delta ${diff == null || Math.abs(diff) < 0.5 * 10 ** -digits ? 'is-flat' : diff > 0 ? 'is-up' : 'is-down'}">${diff == null ? '–' : `${signedNum(diff, digits)}${deltaUnit}`}</span><span class="dz-sub">최종 − 1차시</span></span>` : ''}
    </div>`;
  }).join('')}<div class="stagedots__row dz-axis" aria-hidden="true"><span></span><div class="stagedots__lane"><span class="stagedots__who"></span><div class="dz-axis__ticks">${axis.ticks.map((t) => `<span style="left:${at(t)}">${num(t, axis.digits)}</span>`).join('')}</div></div>${delta ? '<span></span>' : ''}</div></div>`;
  return figure({
    title,
    note: [note, zoom].filter(Boolean).join(' '),
    legend: `<ul class="chart-legend" aria-label="범례">${STAGE_KEYS.map((s) => `<li><span class="chart-key chart-key--${s.cls}" aria-hidden="true"></span>${s.label}</li>`).join('')}</ul>`,
    body,
    table: foldTable('표로 보기', dashTable(['', ...STAGE_KEYS.map((s) => s.label)], rows.map((r) => ({ head: r.label, cells: STAGE_KEYS.map((s) => text(r.values[s.key])) })), title)),
  });
}

/**
 * 비율 막대 비교(0~100%): rows: [{ label, sub, values: { 계열 key: { n, k, text? } } }], series: [{ key, label, tone: 'a'|'b' }]
 * 막대 끝에 "비율 (k/n)"을 쓴다(text를 주면 그 글). n이 0이면 "해당 없음"
 */
export function rateBars({ title, note = '', rows, series }) {
  const text = (v) => (v.n ? v.text ?? `${Math.round((v.k / v.n) * 100)}% (${v.k}/${v.n})` : '해당 없음');
  const body = `<div class="ratebars">${rows.map((r) => `<div class="ratebars__row${r.strong ? ' is-strong' : ''}">
    <span class="dz-label">${escapeHtml(r.label)}${r.sub ? `<span class="dz-sub">${escapeHtml(r.sub)}</span>` : ''}</span>
    <div class="ratebars__bars">${series.map((s) => {
      const v = r.values[s.key];
      const tip = `${r.label}, ${s.label}: ${text(v)}`;
      return `<div class="ratebars__line"><div class="ratebars__track" ${tipAttrs(tip)}>${v.k ? `<span class="ratebars__bar ratebars__bar--${s.tone}" style="width:${(v.k / v.n) * 100}%" aria-hidden="true"></span>` : ''}</div><span class="ratebars__value${v.n ? '' : ' is-none'}">${text(v)}</span></div>`;
    }).join('')}</div>
  </div>`).join('')}</div>`;
  return figure({
    title,
    note,
    legend: series.length < 2 ? '' : `<ul class="chart-legend" aria-label="범례">${series.map((s) => `<li><span class="ratebars__key ratebars__bar--${s.tone}" aria-hidden="true"></span>${escapeHtml(s.label)}</li>`).join('')}</ul>`,
    body,
    table: foldTable('표로 보기', dashTable(['', ...series.map((s) => s.label)], rows.map((r) => ({ head: r.label, cells: series.map((s) => text(r.values[s.key])) })), title)),
  });
}

/** 색 칸 표(달성률): rows: [{ label, cells: [{ before, after, n }] }], 값은 0~100. 칸마다 숫자를 함께 쓴다 */
export function heatTable({ head, rows, label }) {
  const tone = (v) => (v == null ? 0 : v < 50 ? 1 : v < 70 ? 2 : v < 85 ? 4 : 5);
  const chip = (v) => `<span class="heat__chip likert__seg--${tone(v) || 3}">${v == null ? '–' : `${Math.round(v)}%`}</span>`;
  return `<ul class="chart-legend heat__legend" aria-label="색의 뜻">${[[1, '50% 미만'], [2, '50~69%'], [4, '70~84%'], [5, '85% 이상']].map(([t, text]) => `<li><span class="likert-key likert__seg--${t}" aria-hidden="true"></span>${text}</li>`).join('')}</ul>
  ${dashTable(head, rows.map((r) => ({ head: r.label, cells: r.cells.map((c) => `<span class="heat__pair">${chip(c.before)}<span aria-hidden="true">→</span><span class="visually-hidden">에서</span>${chip(c.after)}</span>`) })), label)}`;
}

/** 사전(가로) × 사후(세로) 점그림. 대각선 위의 점은 오른 학생. points: [{ x, y, label }] */
export function pairPlot({ title, note = '', points, low = 1, high = 5, xName = '사전', yName = '사후', measure = '평균', words = {} }) {
  const w = { up: '오른 학생', down: '내린 학생', legend: ['오름', '같음', '내림'], change: '변화', ...words };
  const lowest = Math.min(...points.flatMap((p) => [p.x, p.y]));
  const min = Math.max(low, Math.floor(lowest * 2 - 0.2) / 2);
  const ticks = [];
  const step = high - min > 2.5 ? 1 : 0.5;
  for (let t = high; t >= min - 1e-9; t -= step) ticks.unshift(Math.round(t * 10) / 10);
  const at = placer({ min, max: high });
  const spots = [...points.reduce((m, p) => {
    const k = `${p.x.toFixed(2)}|${p.y.toFixed(2)}`;
    m.set(k, [...(m.get(k) ?? []), p]);
    return m;
  }, new Map()).values()];
  const body = `<div class="pairplot">
    <span class="pairplot__ylabel">세로: ${escapeHtml(yName)} ${escapeHtml(measure)}</span>
    <div class="pairplot__plot">
      ${ticks.map((t) => `<span class="pairplot__h" style="bottom:${at(t)}" aria-hidden="true"><span>${t}</span></span><span class="pairplot__v" style="left:${at(t)}" aria-hidden="true"><span>${t}</span></span>`).join('')}
      <svg class="pairplot__diag" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="100" x2="100" y2="0" vector-effect="non-scaling-stroke"></line></svg>
      <span class="pairplot__zone is-up" aria-hidden="true">↑ ${escapeHtml(w.up)}</span><span class="pairplot__zone is-down" aria-hidden="true">${escapeHtml(w.down)} ↓</span>
      ${spots.map((g) => {
        const p = g[0];
        const tip = `${xName} ${num(p.x)}, ${yName} ${num(p.y)}: ${g.map((x) => x.label).join(', ')}`;
        const cls = p.y - p.x > 1e-9 ? 'is-up' : p.x - p.y > 1e-9 ? 'is-down' : 'is-same';
        return `<span class="pairplot__dot ${cls}${g.length > 1 ? ' is-many' : ''}" style="left:${at(p.x)};bottom:${at(p.y)}" ${tipAttrs(tip)}>${g.length > 1 ? `<span aria-hidden="true">${g.length}</span>` : ''}</span>`;
      }).join('')}
    </div>
    <span class="pairplot__xlabel">가로: ${escapeHtml(xName)} ${escapeHtml(measure)}</span>
  </div>`;
  return figure({
    title,
    note,
    legend: keys([['pair-key is-up', w.legend[0]], ['pair-key is-same', w.legend[1]], ['pair-key is-down', w.legend[2]]]),
    body,
    table: foldTable('표로 보기', dashTable(['', xName, yName, w.change], points.map((p) => ({ head: p.label, cells: [num(p.x), num(p.y), signedNum(p.y - p.x)] })), title)),
  });
}

// ── 화면 부품 ──
const BADGE_ICON = { clear: '●', weak: '◐', unsure: '○' };
/** 판정 표: 모양(●◐○)과 글을 함께 쓴다. v: { id: 'clear'|'weak'|'unsure', label } */
export const verdictBadge = (v) => `<span class="verdict verdict--${v.id}"><span aria-hidden="true">${BADGE_ICON[v.id]}</span>${escapeHtml(v.label)}</span>`;

/** 짧은 발견 카드 줄. list: [{ kicker, value, unit, text, tone: 'up'|'weak'|'flat'|'info' }] */
export const findings = (list) => `<ul class="dash-findings">${list.map((f) => `<li class="finding finding--${f.tone ?? 'info'}">
  <span class="finding__kicker">${escapeHtml(f.kicker)}</span>
  <span class="finding__value">${escapeHtml(f.value)}${f.unit ? `<span class="finding__unit">${escapeHtml(f.unit)}</span>` : ''}</span>
  <span class="finding__text">${escapeHtml(f.text)}</span>
</li>`).join('')}</ul>`;

// ── 분석 풀이(2026-12-06 사용자 요청) ──
// 카드마다 파란 답 칸 아래에 접어 둔다. 중·고등학생도 읽을 수 있게 "왜 → 자료 → 방법(도구의 배경) → 결과 → 뜻 → 한계 → 생각해 볼 점" 차례로 쓴다.
// 글에서 **굵게**만 쓸 수 있다(나머지는 그대로 글자로 보인다).
const richText = (text) => escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const paras = (v) => (Array.isArray(v) ? v : [v]).filter(Boolean);
const NOTE_PARTS = [
  ['why', '왜 이 분석을 했나요?'],
  ['data', '어떤 자료를 썼나요?'],
  ['how', '어떻게 분석했나요?'],
  ['result', '무엇이 나왔나요?'],
  ['meaning', '그래서 무슨 뜻인가요?'],
  ['limits', '조심해서 볼 점(한계)'],
  ['think', '더 생각해 볼 점'],
];
const LIST_PARTS = new Set(['limits', 'think']);
/** 분석 도구 한 가지: 이름, 왜 이 도구를 가져왔는지(배경), 어떻게 계산하는지, 읽는 법 */
const toolBox = (t) => `<div class="explain-tool">
  <p class="explain-tool__name"><span class="explain-tool__tag">분석 도구</span>${escapeHtml(t.name)}</p>
  ${t.why ? `<p><b>왜 가져왔나요?</b> ${richText(t.why)}</p>` : ''}
  ${t.what ? `<p><b>어떻게 계산하나요?</b> ${richText(t.what)}</p>` : ''}
  ${t.read ? `<p><b>어떻게 읽나요?</b> ${richText(t.read)}</p>` : ''}
</div>`;
/**
 * 분석 풀이(접힘). note: { why, data, how, tools: [{ name, why, what, read }], result, meaning, limits, think }
 * 값은 문단 글 하나나 문단 글 목록. limits·think는 점 목록으로 쓴다. 비어 있는 칸은 그리지 않는다.
 */
export function explainFold(note, summary = '이 분석 풀어 읽기: 왜 했고, 무엇을 알 수 있나요?') {
  if (!note) return '';
  const part = ([key, title]) => {
    const list = paras(note[key]);
    const tools = key === 'how' ? note.tools ?? [] : [];
    if (!list.length && !tools.length) return '';
    const text = LIST_PARTS.has(key)
      ? `<ul class="explain__list">${list.map((p) => `<li>${richText(p)}</li>`).join('')}</ul>`
      : list.map((p) => `<p>${richText(p)}</p>`).join('');
    return `<section class="explain__part explain__part--${key}"><h3 class="explain__title">${escapeHtml(title)}</h3>${text}${tools.map(toolBox).join('')}</section>`;
  };
  return `<details class="dash-explain"><summary><span class="dash-explain__label">${escapeHtml(summary)}</span><span class="dash-explain__hint" aria-hidden="true">눌러서 열기</span></summary>
  <div class="explain">${NOTE_PARTS.map(part).join('')}</div>
</details>`;
}

/** 질문 하나를 다루는 카드. answer는 그 질문에 대한 한두 문장 답(글), note는 접어 두는 분석 풀이(explainFold) */
export const dashCard = ({ id, question, answer = '', note = null, body }) => `<section class="panel dash-card" id="${id}" aria-labelledby="${id}-h" tabindex="-1">
  <header class="dash-card__head"><h2 id="${id}-h" class="dash-card__question">${escapeHtml(question)}</h2>${answer ? `<p class="dash-card__answer">${escapeHtml(answer)}</p>` : ''}${explainFold(note)}</header>
  ${body}
</section>`;

/** 화면 안에서 칸으로 가는 단추 줄(주소의 #은 화면 이동에 쓰므로 단추로 만든다). items: [[칸 id, 이름]] */
export const jumpBar = (items) => `<nav class="dash-jump" aria-label="이 화면의 칸"><span class="dash-jump__title">바로 가기</span>${items.map(([id, label]) => `<button type="button" data-jump="${id}">${escapeHtml(label)}</button>`).join('')}</nav>`;
/** data-jump 단추를 눌렀을 때: 그 칸을 펼치고(접힘이면) 보이는 곳으로 옮긴 뒤 초점을 준다. 처리했으면 true */
export function handleJump(root, event) {
  const b = event.target.closest('[data-jump]');
  if (!b) return false;
  const target = root.querySelector(`#${CSS.escape(b.dataset.jump)}`);
  if (!target) return true;
  if (target.tagName === 'DETAILS') target.open = true;
  target.scrollIntoView({ block: 'start' }); // 화면이 길어 부드럽게 옮기면 오래 걸리므로 바로 옮긴다
  (target.tagName === 'DETAILS' ? target.querySelector('summary') : target).focus({ preventScroll: true });
  return true;
}

/** 용어 설명(접힘). terms: [{ name, mean, read, here }] — 뜻, 읽는 법, 이 결과에서의 값 */
export const glossary = (id, title, terms) => `<details class="dash-glossary" id="${id}">
  <summary><span>${escapeHtml(title)}</span><span class="meta">용어 ${terms.length}개</span></summary>
  <dl class="glossary">${terms.map((t) => `<div class="glossary__term">
    <dt>${escapeHtml(t.name)}</dt>
    <dd><p>${escapeHtml(t.mean)}</p>${t.read ? `<p><b>읽는 법</b> ${escapeHtml(t.read)}</p>` : ''}${t.here ? `<p class="glossary__here"><b>이 결과에서는</b> ${escapeHtml(t.here)}</p>` : ''}</dd>
  </div>`).join('')}</dl>
</details>`;

/** 여러 개 중 하나 고르기(라디오 단추 모양). options: [{ id, label, sub }] */
export const choiceChips = ({ name, legend, options, value }) => `<fieldset class="dash-choice"><legend>${escapeHtml(legend)}</legend>
  <div class="dash-choice__row">${options.map((o) => `<label class="dash-choice__item"><input type="radio" name="${name}" id="${name}-${escapeHtml(o.id)}" value="${escapeHtml(o.id)}"${o.id === value ? ' checked' : ''}><span>${escapeHtml(o.label)}${o.sub ? `<small>${escapeHtml(o.sub)}</small>` : ''}</span></label>`).join('')}</div>
</fieldset>`;
