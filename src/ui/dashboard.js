// 연구 결과 대시보드 부품 (2026-12-04 사용자 요청: 연구 분석 탭들이 함께 쓴다)
// 차례: 핵심 결과(큰 숫자와 한 문장) → 짧은 발견 카드 → 질문마다 카드(제목은 질문, 바로 아래에 답) → 표 → 용어 설명(접힘)
// 차트 규칙: 가로축은 자료에 맞춰 좁히고 그 사실을 적는다, 값은 점 옆에 바로 쓴다, 색만으로 뜻을 나누지 않는다(모양·글 함께),
// 모든 표시는 마우스·키보드 초점에 설명(data-tip)이 뜨고 같은 값을 표로도 볼 수 있다. 말풍선은 ui/charts.js의 bindChartTips가 맡는다.

import { escapeHtml } from './dom.js';

const num = (v, d = 2) => (v == null ? '–' : Number(v).toFixed(d));
export const signedNum = (v, d = 2) => (v == null ? '–' : `${Number(v.toFixed(d)) > 0 ? '+' : Number(v.toFixed(d)) < 0 ? '−' : '±'}${Math.abs(v).toFixed(d)}`);
export const percentText = (v) => (v == null ? '–' : `${Math.round(v * 100)}%`);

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
  const step = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5].find((s) => (hi - lo) / s <= 7) ?? 10;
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

export const LIKERT_LEVELS = ['전혀 그렇지 않다', '그렇지 않다', '보통이다', '그렇다', '매우 그렇다'];
/**
 * 응답 분포(100% 누적 막대). groups: [{ label, rows: [{ label, shares: [5], counts: [5], agree }] , change }]
 * change: 긍정(4·5점) 비율의 변화(0~1 차이)
 */
export function likertBars({ title, note = '', groups }) {
  const body = `<div class="likert">${groups.map((g) => `<div class="likert__group">
      <div class="likert__head"><span class="likert__name">${escapeHtml(g.label)}</span><span class="dz-delta ${Math.round(g.change * 100) > 0 ? 'is-up' : Math.round(g.change * 100) < 0 ? 'is-down' : 'is-flat'}">긍정 ${signedNum(g.change * 100, 0)}%p</span></div>
      ${g.rows.map((r) => `<div class="likert__row">
        <span class="likert__when">${escapeHtml(r.label)}</span>
        <div class="likert__bar">${r.shares.map((s, i) => {
          if (!s) return '';
          const tip = `${g.label} ${r.label}, ${i + 1}점(${LIKERT_LEVELS[i]}): ${percentText(s)} (${r.counts[i]}개)`;
          return `<span class="likert__seg likert__seg--${i + 1}" style="flex-grow:${s}" ${tipAttrs(tip)}>${s >= 0.09 ? `<span aria-hidden="true">${Math.round(s * 100)}</span>` : ''}</span>`;
        }).join('')}</div>
        <span class="likert__agree"><b>${percentText(r.agree)}</b><span class="dz-sub">4·5점</span></span>
      </div>`).join('')}
    </div>`).join('')}</div>`;
  return figure({
    title,
    note,
    legend: `<ul class="chart-legend" aria-label="범례">${LIKERT_LEVELS.map((t, i) => `<li><span class="likert-key likert__seg--${i + 1}" aria-hidden="true">${i + 1}</span>${escapeHtml(t)}</li>`).join('')}</ul>`,
    body,
    table: foldTable('표로 보기', dashTable(['', ...LIKERT_LEVELS.map((t, i) => `${i + 1} ${t}`), '4·5점'], groups.flatMap((g) => g.rows.map((r) => ({ head: `${g.label} ${r.label}`, cells: [...r.shares.map((s, i) => `${percentText(s)} (${r.counts[i]})`), percentText(r.agree)] }))), title)),
  });
}

/** 사전(가로) × 사후(세로) 점그림. 대각선 위의 점은 오른 학생. points: [{ x, y, label }] */
export function pairPlot({ title, note = '', points, low = 1, high = 5 }) {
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
    <span class="pairplot__ylabel">세로: 사후 평균</span>
    <div class="pairplot__plot">
      ${ticks.map((t) => `<span class="pairplot__h" style="bottom:${at(t)}" aria-hidden="true"><span>${t}</span></span><span class="pairplot__v" style="left:${at(t)}" aria-hidden="true"><span>${t}</span></span>`).join('')}
      <svg class="pairplot__diag" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="100" x2="100" y2="0" vector-effect="non-scaling-stroke"></line></svg>
      <span class="pairplot__zone is-up" aria-hidden="true">↑ 오른 학생</span><span class="pairplot__zone is-down" aria-hidden="true">내린 학생 ↓</span>
      ${spots.map((g) => {
        const p = g[0];
        const tip = `사전 ${num(p.x)}, 사후 ${num(p.y)}: ${g.map((x) => x.label).join(', ')}`;
        const cls = p.y - p.x > 1e-9 ? 'is-up' : p.x - p.y > 1e-9 ? 'is-down' : 'is-same';
        return `<span class="pairplot__dot ${cls}${g.length > 1 ? ' is-many' : ''}" style="left:${at(p.x)};bottom:${at(p.y)}" ${tipAttrs(tip)}>${g.length > 1 ? `<span aria-hidden="true">${g.length}</span>` : ''}</span>`;
      }).join('')}
    </div>
    <span class="pairplot__xlabel">가로: 사전 평균</span>
  </div>`;
  return figure({
    title,
    note,
    legend: keys([['pair-key is-up', '오름'], ['pair-key is-same', '같음'], ['pair-key is-down', '내림']]),
    body,
    table: foldTable('표로 보기', dashTable(['', '사전', '사후', '변화'], points.map((p) => ({ head: p.label, cells: [num(p.x), num(p.y), signedNum(p.y - p.x)] })), title)),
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

/** 질문 하나를 다루는 카드. answer는 그 질문에 대한 한두 문장 답(글) */
export const dashCard = ({ id, question, answer = '', body }) => `<section class="panel dash-card" id="${id}" aria-labelledby="${id}-h" tabindex="-1">
  <header class="dash-card__head"><h2 id="${id}-h" class="dash-card__question">${escapeHtml(question)}</h2>${answer ? `<p class="dash-card__answer">${escapeHtml(answer)}</p>` : ''}</header>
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
