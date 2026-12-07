// 연구 분석 > 설문 구조(CFA) (2026-12-07 사용자 요청)와 "한눈에 보기"의 이 칸.
// 사전·사후 설문을 따로 4요인(개념적 이해·비판적 평가·자기효능감·윤리적 인식, 5문항씩) CFA로 보고, 1요인 모형과 견주며 신뢰도를 함께 본다.
// 학생 수가 50명 안팎이라 CFA는 "확정"이 아니라 영역별 결과를 얼마나 조심해서 읽을지 알려 주는 점검으로 보여 준다.
// 계산은 services/paperCfaStats.js(화면에서만, 저장·전송 없음). 화면과 CSV에는 학생별 값을 넣지 않는다.

import { CFA_SETS, FIT_RULES, fitGrade, surveyCfa } from '../../services/paperCfaStats.js';
import { toCsv } from '../../services/paperAnalysis.js';
import { paperSession } from '../../state/paperStore.js';
import { notice } from '../../ui/components.js';
import { choiceChips, dashCard, dashTable, dumbbell, explainFold, findings, glossary, jumpBar, verdictBadge } from '../../ui/dashboard.js';
import { escapeHtml } from '../../ui/dom.js';
import { paperNote } from './paperNotes.js';

const n2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');
const n3 = (v) => (Number.isFinite(v) ? v.toFixed(3).replace(/^(-?)0\./, '$1.') : '–');
const pText = (p) => (p == null ? '–' : p < 0.001 ? '< .001' : p.toFixed(3).replace(/^0/, ''));
const WHEN = [['pre', '사전'], ['post', '사후']];
const BADGE = { good: { id: 'clear', label: '좋음' }, ok: { id: 'weak', label: '받아들일 만함' }, poor: { id: 'unsure', label: '나쁨' } };
const badge = (grade) => (grade ? verdictBadge(BADGE[grade]) : '');
const itemName = (name) => name.replace(/^(\d+)\.\s*(나는\s+)?/, '$1. ');
const shortItem = (name) => {
  const s = itemName(name);
  return s.length > 26 ? `${s.slice(0, 25)}…` : s;
};

// 같은 자료로 다시 그릴 때 다시 계산하지 않는다(사전·사후 × 두 모형, 수십 ms)
const cache = new Map();
export function cfaData(survey, surveys, filter) {
  const set = survey?.sets?.find((s) => s.id === 'all');
  if (!set || !surveys?.length) return null;
  const key = `${paperSession()}|${filter}|${surveys.length}`;
  if (!cache.has(key)) cache.set(key, surveyCfa(surveys, set, filter));
  return cache.get(key);
}

/** 사전·사후 중 하나라도 계산이 됐는지 */
const usable = (d) => d && (d.pre.four.ok || d.post.four.ok);
const pairsOf = (d, when) => {
  const f = d[when].four;
  if (!f.ok) return [];
  const out = [];
  d.factors.forEach((a, i) => d.factors.forEach((b, j) => { if (j > i) out.push({ a: a.name, b: b.name, i, j, r: f.phi[i][j], se: f.phiSe[i][j] }); }));
  return out;
};
/** 전체 판정: 두 시점의 CFI·RMSEA로 */
function overall(d) {
  const grades = WHEN.flatMap(([w]) => (d[w].four.ok ? [fitGrade(FIT_RULES[0], d[w].four.cfi), fitGrade(FIT_RULES[2], d[w].four.rmsea)] : []));
  if (!grades.length) return { id: 'unsure', label: '계산하지 못함' };
  if (grades.every((g) => g === 'good')) return { id: 'clear', label: '잘 맞음' };
  if (grades.every((g) => g !== 'poor')) return { id: 'weak', label: '대체로 맞음' };
  return { id: 'unsure', label: '잘 맞지 않음' };
}
const headline = (d, v) => ({
  clear: '네 영역으로 나눈 설문 구조가 응답에 잘 맞습니다.',
  weak: '네 영역으로 나눈 설문 구조가 응답에 대체로 맞습니다.',
  unsure: '네 영역으로 나눈 설문 구조는 응답에 잘 맞지 않습니다.',
}[v.id]);
const maxPair = (d, when) => [...pairsOf(d, when)].sort((x, y) => y.r - x.r)[0];

function hero(d) {
  const v = overall(d);
  const chips = WHEN.map(([w, label]) => {
    const x = d[w];
    return [`${label} 설문`, x.four.ok ? `CFI ${n2(x.four.cfi)}` : '–', x.four.ok ? `RMSEA ${n3(x.four.rmsea)} · 학생 ${x.n}명` : x.four.error ?? '계산하지 못함'];
  });
  const q = d.pre.four.q ?? d.post.four.q;
  const n = Math.min(...WHEN.map(([w]) => d[w].n));
  chips.push(['추정한 값의 수', `${q ?? '–'}개`, `학생 수는 그 ${q ? (n / q).toFixed(1) : '–'}배(흔한 기준은 5~10배 이상)`]);
  const improper = WHEN.filter(([w]) => d[w].four.improper).map(([, l]) => l);
  return `<section class="panel dash-hero" aria-labelledby="cf-hero">
    <h2 id="cf-hero" class="dash-hero__title">${escapeHtml(headline(d, v))}</h2>
    <div class="dash-hero__body">
      <div class="dash-hero__main">
        <span class="dash-hero__eyebrow">4요인 모형의 적합도</span>
        <span class="dash-hero__value">${WHEN.map(([w, l]) => `<span${w === 'pre' ? ' class="dash-hero__from"' : ''}>${l} ${d[w].four.ok ? n2(d[w].four.cfi) : '–'}</span>`).join('<span aria-hidden="true">·</span>')}</span>
        <span class="dash-hero__badges">${verdictBadge(v)}<span class="meta">CFI(1에 가까울수록 좋음)</span></span>
      </div>
      <dl class="dash-hero__chips">${chips.map(([k, val, sub]) => `<div><dt>${escapeHtml(k)}</dt><dd><b>${escapeHtml(val)}</b><span>${escapeHtml(sub)}</span></dd></div>`).join('')}</dl>
    </div>
    <p class="dash-hero__why">${escapeHtml(`학생이 ${n}명 안팎이라 CFA에 필요한 수(흔히 150~200명 이상)에 크게 못 미칩니다. 이 결과는 설문 구조를 확정하는 것이 아니라, 영역별 결과를 얼마나 조심해서 읽을지 알려 주는 점검입니다.${improper.length ? ` ${improper.join('·')} 설문은 부적절한 해(요인 상관이 너무 높음)가 나왔습니다.` : ''}`)}</p>
  </section>`;
}

function highlights(d) {
  const list = [];
  const weakest = WHEN.flatMap(([w, l]) => (d[w].four.ok ? d[w].four.loadings.map((x) => ({ ...x, when: l })) : [])).sort((a, b) => a.std - b.std)[0];
  if (weakest) list.push({ kicker: '가장 약하게 묶인 문항', value: n2(weakest.std), text: `${weakest.when} ${shortItem(d.items[weakest.item].name)} (표준화 적재량, .5 미만이면 약함)`, tone: weakest.std < 0.5 ? 'weak' : 'info' });
  const top = WHEN.map(([w, l]) => ({ p: maxPair(d, w), l })).filter((x) => x.p).sort((a, b) => b.p.r - a.p.r)[0];
  if (top) list.push({ kicker: '가장 많이 겹치는 두 영역', value: n2(top.p.r), text: `${top.l} ${top.p.a} ↔ ${top.p.b} (요인 상관, .85를 넘으면 구별이 어려움)`, tone: top.p.r > 0.85 ? 'weak' : 'info' });
  const better = WHEN.filter(([w]) => d[w].compare);
  if (better.length) {
    const wins = better.filter(([w]) => d[w].compare.p < 0.05 && d[w].compare.aic > 0).length;
    list.push({ kicker: '하나로 볼 때보다 네 영역이 나은가', value: wins === better.length ? '나음' : wins ? '일부만' : '아님', text: `χ² 차이 검정과 AIC로 1요인 모형과 견줌(${better.map(([, l]) => l).join('·')})`, tone: wins === better.length ? 'up' : 'weak' });
  }
  const om = WHEN.flatMap(([w]) => d[w].rel.map((r) => r.omega)).filter(Number.isFinite);
  if (om.length) list.push({ kicker: '영역 점수의 신뢰도 ω', value: `${n2(Math.min(...om))}~${n2(Math.max(...om))}`, text: '.70 이상이면 영역 점수를 한 덩어리로 써도 될 만큼 일관됨', tone: Math.min(...om) >= 0.7 ? 'up' : 'weak' });
  return findings(list);
}

function fitCard(d) {
  const rows = [
    { head: 'χ² (자유도)', cells: WHEN.map(([w]) => (d[w].four.ok ? `${d[w].four.chi2.toFixed(1)} (${d[w].four.df})` : '–')), rule: '작을수록 좋음. 학생 수에 민감함' },
    { head: 'χ² 검정 p', cells: WHEN.map(([w]) => (d[w].four.ok ? pText(d[w].four.pvalue) : '–')), rule: '.05보다 크면 "모형과 다르다고 할 수 없음"' },
    ...FIT_RULES.map((r) => ({
      head: r.label,
      cells: WHEN.map(([w]) => {
        const f = d[w].four;
        if (!f.ok) return '–';
        const v = f[r.id];
        const range = r.id === 'rmsea' ? ` <span class="dz-sub">90% 구간 ${n3(f.rmseaLo)}~${n3(f.rmseaHi)}</span>` : '';
        return `<b>${r.id === 'rmsea' || r.id === 'srmr' ? n3(v) : n2(v)}</b> ${badge(fitGrade(r, v))}${range}`;
      }),
      rule: r.rule,
    })),
  ];
  const answer = WHEN.filter(([w]) => d[w].four.ok).map(([w, l]) => {
    const f = d[w].four;
    const grades = FIT_RULES.map((r) => fitGrade(r, f[r.id]));
    const good = grades.filter((g) => g !== 'poor').length;
    return `${l} 설문은 적합도 지수 4개 중 ${good}개가 기준을 넘었습니다(CFI ${n2(f.cfi)}, RMSEA ${n3(f.rmsea)}).`;
  }).join(' ') || '계산할 수 있는 설문이 없습니다.';
  return dashCard({
    id: 'cf-fit',
    question: '네 영역으로 나눈 모형이 학생들의 응답에 맞나?',
    answer,
    note: paperNote('cfa', 'fitNote', d),
    body: `${dashTable(['지수', '사전', '사후', '흔한 기준'], rows.map((r) => ({ head: r.head, cells: [...r.cells, `<span class="dash-wrap">${escapeHtml(r.rule)}</span>`] })), '4요인 모형의 적합도')}
      <p class="meta">사전은 사전 설문을 낸 학생 ${d.pre.n}명, 사후는 사후 설문을 낸 학생 ${d.post.n}명입니다(짝짓지 않음). 최대우도로 추정했고 학생 수가 적어 지수가 크게 흔들릴 수 있습니다. 기준은 Hu와 Bentler(1999) 등이 쓰는 어림이며 절대적인 선이 아닙니다.</p>`,
  });
}

function loadingCard(d) {
  const groups = d.factors.map((f) => {
    const rows = f.items.map((i) => {
      const at = (w) => (d[w].four.ok ? d[w].four.loadings[i].std : null);
      return { label: shortItem(d.items[i].name), pre: at('pre'), post: at('post') };
    }).filter((r) => r.pre != null && r.post != null);
    return { f, rows };
  });
  const weak = WHEN.flatMap(([w, l]) => (d[w].four.ok ? d[w].four.loadings.filter((x) => x.std < 0.5).map((x) => `${l} ${d.items[x.item].name.match(/^\d+/)?.[0]}번`) : []));
  const answer = weak.length
    ? `표준화 적재량이 .5보다 작은 문항은 ${weak.join(', ')}입니다. 이 문항들은 자기 영역과 덜 묶입니다. 나머지 문항은 자기 영역과 잘 묶입니다.`
    : '모든 문항의 표준화 적재량이 .5 이상이라, 문항마다 자기 영역과 잘 묶입니다.';
  const table = d.factors.flatMap((f) => f.items.map((i) => {
    const cell = (w) => {
      if (!d[w].four.ok) return '–';
      const l = d[w].four.loadings[i];
      const rest = d[w].rel[d.factors.indexOf(f)]?.itemRest.find((x) => x.item === i)?.r;
      return `<b>${n2(l.std)}</b> <span class="dz-sub">R² ${n2(l.r2)} · 문항-나머지 ${n2(rest)}</span>`;
    };
    return { head: `${itemName(d.items[i].name)}`, cells: [escapeHtml(f.name), cell('pre'), cell('post')] };
  }));
  return dashCard({
    id: 'cf-load',
    question: '문항은 자기 영역을 잘 재나?',
    answer,
    note: paperNote('cfa', 'loadNote', d),
    body: `<div class="dz-wide">${groups.filter((g) => g.rows.length).map((g) => dumbbell({ title: `${g.f.name}: 표준화 적재량`, rows: g.rows, low: 0, high: 1, unit: '' })).join('')}</div>
      <details class="disclosure"><summary>20문항 모두 표로 보기</summary>${dashTable(['문항', '영역', '사전', '사후'], table, '문항별 적재량')}</details>
      <p class="meta">표준화 적재량은 문항 점수가 그 영역으로 얼마나 설명되는지(0~1)입니다. .7 이상이면 강하게, .5 미만이면 약하게 묶인 것으로 봅니다. R²는 그 제곱(설명되는 비율)입니다.</p>`,
  });
}

function corrCard(d) {
  const lines = (w) => pairsOf(d, w);
  const all = d.factors.flatMap((a, i) => d.factors.slice(i + 1).map((b) => [a.name, b.name, i, d.factors.indexOf(b)]));
  const fl = (w, i, j) => {
    const r = d[w].rel;
    if (!d[w].four.ok || !r[i]?.ave || !r[j]?.ave) return null;
    return Math.abs(d[w].four.phi[i][j]) < Math.min(Math.sqrt(r[i].ave), Math.sqrt(r[j].ave));
  };
  const rows = all.map(([a, b, i, j]) => ({
    head: `${a} ↔ ${b}`,
    cells: WHEN.map(([w]) => {
      const p = lines(w).find((x) => x.i === i && x.j === j);
      if (!p) return '–';
      const lo = p.se == null ? null : p.r - 1.96 * p.se;
      const hi = p.se == null ? null : p.r + 1.96 * p.se;
      const tag = p.r >= 1 ? verdictBadge({ id: 'unsure', label: '1 이상(부적절)' }) : p.r > 0.85 ? verdictBadge({ id: 'unsure', label: '구별 어려움' }) : verdictBadge({ id: 'clear', label: '구별됨' });
      const f = fl(w, i, j);
      return `<b>${n2(p.r)}</b> ${tag}<span class="dz-sub">${lo == null ? '' : `95% 구간 ${n2(lo)}~${n2(hi)} · `}${f == null ? '' : f ? 'AVE 기준 통과' : 'AVE 기준 못 넘음'}</span>`;
    }),
  }));
  const over = WHEN.map(([w, l]) => ({ l, n: lines(w).filter((p) => p.r > 0.85).length, total: lines(w).length, improper: d[w].four.improper })).filter((x) => x.total);
  const answer = over.map((x) => `${x.l} 설문은 영역 쌍 ${x.total}개 중 ${x.n}개의 요인 상관이 .85를 넘습니다.${x.improper ? ' 요인 상관이 너무 높아 부적절한 해가 나왔습니다.' : ''}`).join(' ') + (over.some((x) => x.n) ? ' 높게 겹치는 영역끼리는 따로 해석하기 어렵습니다.' : '');
  const improper = WHEN.filter(([w]) => d[w].four.improper);
  return dashCard({
    id: 'cf-corr',
    question: '네 영역은 서로 구별되나?',
    answer: answer || '계산할 수 있는 설문이 없습니다.',
    note: paperNote('cfa', 'corrNote', d),
    body: `${dashTable(['영역 쌍', '사전', '사후'], rows, '요인 상관')}
      ${improper.length ? notice('warn', `${improper.map(([, l]) => l).join('·')} 설문: 부적절한 해`, '요인 상관 행렬이 성립하지 않거나(양정치가 아님) 상관이 1 이상이거나 문항의 남은 분산이 0에 가깝습니다. 학생 수가 적거나, 두 영역을 사실상 같은 것으로 답했을 때 생깁니다. 이 시점의 영역별 결과는 특히 조심해서 읽으세요.') : ''}
      <p class="meta">요인 상관은 측정 오차를 걷어 낸 두 영역 사이의 상관입니다. .85를 넘으면 두 영역을 따로 재고 있다고 보기 어렵습니다(판별 타당도). "AVE 기준"은 각 영역이 자기 문항을 설명하는 몫(AVE의 제곱근)이 다른 영역과의 상관보다 큰지 봅니다(Fornell–Larcker).</p>`,
  });
}

function modelCard(d) {
  const row = (label, f) => ({ head: label, cells: f?.ok ? [`${f.chi2.toFixed(1)} (${f.df})`, n2(f.cfi), n3(f.rmsea), f.aic.toFixed(1), f.bic.toFixed(1)] : ['–', '–', '–', '–', '–'] });
  const body = WHEN.map(([w, l]) => {
    const x = d[w];
    const c = x.compare;
    return `<h3 class="grade-sub__title">${l} 설문 (${x.n}명)</h3>
      ${dashTable(['모형', 'χ² (자유도)', 'CFI', 'RMSEA', 'AIC', 'BIC'], [row('네 영역(4요인)', x.four), row('하나로 봄(1요인)', x.one)], `${l} 모형 비교`)}
      ${c ? `<p class="meta">χ² 차이 ${c.diff.toFixed(1)} (자유도 ${c.ddf}), p ${pText(c.p)}. AIC는 1요인이 ${c.aic.toFixed(1)}, BIC는 ${c.bic.toFixed(1)}만큼 ${c.aic > 0 ? '큽니다(4요인이 나음)' : '작습니다(1요인이 나음)'}.</p>` : ''}`;
  }).join('');
  const answer = WHEN.filter(([w]) => d[w].compare).map(([w, l]) => {
    const c = d[w].compare;
    return `${l} 설문은 ${c.p < 0.05 && c.aic > 0 ? '네 영역으로 나눈 모형이 하나로 본 모형보다 분명히 잘 맞습니다' : '네 영역으로 나눈 모형이 하나로 본 모형보다 낫다고 하기 어렵습니다'}.`;
  }).join(' ') || '계산할 수 있는 설문이 없습니다.';
  return dashCard({ id: 'cf-models', question: '네 영역으로 나누는 것이 하나로 보는 것보다 나은가?', answer, note: paperNote('cfa', 'modelNote', d), body });
}

function relCard(d) {
  const rows = d.factors.map((f, i) => ({
    head: f.name,
    cells: WHEN.flatMap(([w]) => {
      const r = d[w].rel[i];
      return r ? [`${n2(r.alpha)}`, `<b>${n2(r.omega)}</b>`, `${n2(r.ave)}${r.ave != null && r.ave < 0.5 ? ' <span class="dz-sub">.5 미만</span>' : ''}`] : ['–', '–', '–'];
    }),
  }));
  const om = WHEN.flatMap(([w]) => d[w].rel.map((r) => r.omega)).filter(Number.isFinite);
  const al = WHEN.flatMap(([w]) => d[w].rel.map((r) => r.alpha)).filter(Number.isFinite);
  const answer = om.length ? `영역마다 신뢰도 ω가 ${n2(Math.min(...om))}~${n2(Math.max(...om))}, α가 ${n2(Math.min(...al))}~${n2(Math.max(...al))}입니다. ${Math.min(...om) >= 0.7 ? '각 영역의 다섯 문항은 같은 방향으로 일관되게 답해졌습니다.' : '일관성이 낮은 영역이 있습니다.'} 다만 일관성이 높다고 영역끼리 구별된다는 뜻은 아닙니다.` : '신뢰도를 계산하지 못했습니다.';
  return dashCard({
    id: 'cf-rel',
    question: '영역 점수는 믿을 만한가?',
    answer,
    note: paperNote('cfa', 'relNote', d),
    body: `${dashTable(['영역', '사전 α', '사전 ω', '사전 AVE', '사후 α', '사후 ω', '사후 AVE'], rows, '영역별 신뢰도')}
      <p class="meta">α(크론바흐)와 ω(맥도널드)는 .70 이상, AVE(평균 분산 추출)는 .50 이상이면 흔히 괜찮다고 봅니다. 모두 같은 번호로 답한 응답이 있으면 높게 나올 수 있습니다(위의 "같은 번호만 고른 응답 빼기"와 견주어 보세요).</p>`,
  });
}

function robustCard(d, other) {
  const n = Math.min(d.pre.n, d.post.n);
  const q = d.pre.four.q ?? d.post.four.q ?? 0;
  const line = (label, x) => WHEN.map(([w, l]) => ({ head: `${label} · ${l}`, cells: x[w].four.ok ? [`${x[w].n}명`, n2(x[w].four.cfi), n3(x[w].four.rmsea), n3(x[w].four.srmr), x[w].four.improper ? '부적절한 해' : x[w].four.converged ? '수렴' : '수렴 안 됨'] : [`${x[w].n}명`, '–', '–', '–', escapeHtml(x[w].four.error ?? '–')] }));
  const sets = [[CFA_SETS.find((s) => s.id === d.filter).label, d], ...(other ? [[CFA_SETS.find((s) => s.id === other.filter).label, other]] : [])];
  const answer = `학생 수(${n}명 안팎)가 추정한 값의 수(${q}개)의 ${(n / Math.max(q, 1)).toFixed(1)}배에 그칩니다. 흔히 권하는 5~10배에 못 미쳐 결과가 학생 몇 명에 따라 크게 달라질 수 있습니다.${other ? ' 같은 번호만 고른 응답을 넣고 빼도 결론(적합도가 기준에 못 미침, 영역끼리 많이 겹침)이 같은지 아래 표로 견주어 보세요.' : ''}`;
  return dashCard({
    id: 'cf-robust',
    question: '이 결과를 얼마나 믿을 수 있나?',
    answer,
    note: paperNote('cfa', 'robustNote', d, other),
    body: `${dashTable(['응답 고르기 · 시점', '학생 수', 'CFI', 'RMSEA', 'SRMR', '해'], sets.flatMap(([label, x]) => line(label, x)), '응답 고르기별 적합도')}
      <p class="meta">5점 척도 답을 연속된 값처럼 다루는 최대우도 추정을 썼습니다. 순서형 자료에 맞는 방법(WLSMV 등)은 학생이 더 많아야 안정됩니다. 결과를 본 뒤에 더한 분석이므로 보고서에는 그렇게 밝혀 주세요.</p>`,
  });
}

function terms(d) {
  const f = d.pre.four.ok ? d.pre.four : d.post.four;
  return [
    { name: '확인적 요인분석(CFA)', mean: '설문을 만든 사람이 미리 정한 구조(여기서는 5문항씩 네 영역)가 실제 응답에 맞는지 확인하는 통계 방법입니다.', read: '구조가 맞으면 영역별 평균을 내어 영역끼리 비교하는 것이 정당해집니다.', here: '사전과 사후 설문을 따로 확인했습니다.' },
    { name: '요인(잠재 변수)', mean: '직접 잴 수 없어서 여러 문항으로 함께 재는 성질입니다. 예: "비판적 평가" 능력.', read: '같은 요인의 문항들은 함께 오르내린다고 가정합니다.', here: '' },
    { name: '표준화 적재량', mean: '문항 점수가 그 요인으로 얼마나 설명되는지를 0~1로 나타낸 값입니다.', read: '.7 이상이면 강하게, .5 미만이면 약하게 묶인 것입니다.', here: f?.ok ? `${Math.min(...f.loadings.map((l) => l.std)).toFixed(2)}~${Math.max(...f.loadings.map((l) => l.std)).toFixed(2)}입니다.` : '' },
    { name: '요인 상관', mean: '측정 오차를 걷어 낸 두 요인 사이의 상관입니다. 문항 평균끼리의 상관보다 큽니다.', read: '.85를 넘으면 두 요인을 구별하기 어렵다고 봅니다. 1 이상이면 부적절한 해입니다.', here: '' },
    { name: 'χ²(카이제곱) 검정', mean: '모형이 그리는 문항 사이의 관계와 실제 관계가 다른지 보는 검정입니다.', read: 'p가 .05보다 크면 "다르다고 할 수 없음"(좋음). 학생이 많으면 작은 차이에도 p가 작아지고, 적으면 검정력이 약합니다.', here: '' },
    { name: 'CFI·TLI', mean: '문항끼리 아무 관계가 없다고 보는 가장 나쁜 모형에 비해 얼마나 나아졌는지(0~1)입니다. TLI는 모형이 복잡한 만큼 깎습니다.', read: '.95 이상 좋음, .90 이상 받아들일 만함.', here: '' },
    { name: 'RMSEA', mean: '모형과 자료가 어긋나는 정도를 자유도 하나당으로 나타낸 값입니다. 90% 구간을 함께 봅니다.', read: '.06 이하 좋음, .08 이하 받아들일 만함, .10 넘으면 나쁨. 학생이 적고 자유도가 클 때 크게 나오는 경향이 있습니다.', here: '' },
    { name: 'SRMR', mean: '실제 문항 상관과 모형이 그리는 문항 상관의 차이를 평균 낸 값입니다.', read: '.08 이하 좋음. 학생 수에 덜 민감합니다.', here: '' },
    { name: 'AIC·BIC', mean: '모형의 맞음과 복잡함을 함께 따지는 값입니다. 서로 다른 모형을 견줄 때 씁니다.', read: '작은 쪽이 낫습니다. 차이가 10 넘게 나면 분명한 차이로 봅니다.', here: '' },
    { name: 'χ² 차이 검정', mean: '1요인 모형은 4요인 모형에서 요인 상관을 모두 1로 묶은 것과 같아, 두 모형의 χ² 차이로 어느 쪽이 나은지 검정합니다.', read: 'p가 .05보다 작으면 네 영역으로 나누는 편이 낫습니다.', here: '' },
    { name: '신뢰도 α·ω', mean: '한 영역의 문항들이 얼마나 일관되게 답해졌는지입니다. ω는 CFA의 적재량으로 구해 문항마다 무게가 달라도 됩니다.', read: '.70 이상이면 괜찮다고 봅니다.', here: '' },
    { name: 'AVE(평균 분산 추출)', mean: '영역이 자기 문항들의 차이를 평균적으로 얼마나 설명하는지입니다(표준화 적재량 제곱의 평균).', read: '.50 이상이면 괜찮다고 봅니다. AVE의 제곱근이 다른 영역과의 상관보다 크면 영역이 구별된다고 봅니다(Fornell–Larcker 기준).', here: '' },
    { name: '부적절한 해', mean: '계산 결과 분산이 0 아래로 가거나 요인 상관이 1을 넘는 등 말이 안 되는 값이 나온 경우입니다(Heywood 사례).', read: '학생이 적거나 모형이 자료와 맞지 않을 때 생깁니다. 그 결과는 해석하지 않습니다.', here: WHEN.filter(([w]) => d[w].four.improper).map(([, l]) => `${l} 설문에서 나왔습니다.`).join(' ') },
    { name: '최대우도(ML) 추정', mean: '지금 자료가 나올 가능성이 가장 큰 값을 찾는 방법입니다. 문항 점수를 연속된 값처럼 다룹니다.', read: '5점 척도는 순서만 있는 값이라 학생이 많으면 순서형 방법(WLSMV)을 함께 쓰는 것이 좋습니다.', here: '' },
  ];
}

/** 설문 구조(CFA) 탭. filter: CFA_SETS의 id */
export function cfaSection(survey, surveys, filter) {
  const d = cfaData(survey, surveys, filter);
  if (!usable(d)) {
    const why = !survey?.sets?.length ? '설문 통계가 아직 없습니다.' : !surveys?.length ? '학생별 설문 응답을 받지 못했습니다.' : `${d.pre.four.error ?? d.post.four.error ?? '계산하지 못했습니다.'}`;
    return `<section class="panel"><h2 class="section-title">설문 구조(CFA)</h2><p class="empty-text">${escapeHtml(why)}</p></section>`;
  }
  const other = cfaData(survey, surveys, filter === 'all' ? 'noFlat' : 'all');
  return `<div class="dash">
    <div class="dash-toolbar">
      ${choiceChips({ name: 'cfaSet', legend: '쓸 응답', value: filter, options: CFA_SETS.map((s) => ({ id: s.id, label: s.label, sub: `사전 ${cfaData(survey, surveys, s.id).pre.n}명 · 사후 ${cfaData(survey, surveys, s.id).post.n}명` })) })}
      <div class="actions actions--start"><button type="button" class="button button--ghost button--small" data-action="cfa-csv">결과표 CSV 내려받기</button><button type="button" class="button button--ghost button--small" data-jump="cf-terms">용어 설명 보기</button></div>
    </div>
    ${hero(d)}
    ${highlights(d)}
    ${jumpBar([['cf-fit', '적합도'], ['cf-load', '문항'], ['cf-corr', '영역 구별'], ['cf-models', '1요인과 견줌'], ['cf-rel', '신뢰도'], ['cf-robust', '믿을 만한가'], ['cf-terms', '용어 설명']])}
    ${fitCard(d)}
    ${loadingCard(d)}
    ${corrCard(d)}
    ${modelCard(d)}
    ${relCard(d)}
    ${robustCard(d, other)}
    ${notice('eye', '이 탭을 읽을 때 주의할 점', '학생이 50명 안팎이라 CFA로 설문 구조를 확정할 수는 없습니다. 영역끼리 많이 겹치거나 적합도가 낮게 나오면, 사전·사후 설문 탭의 "어느 영역이 올랐나"는 조심해서 읽고 전체 20문항 결과에 더 무게를 두세요. 설문을 처음 만든 연구의 타당화 결과(더 많은 학생)가 있다면 그것을 함께 인용하는 것이 좋습니다.')}
    ${glossary('cf-terms', '용어 설명: 이 숫자들은 무엇을 뜻하나요? (눌러서 열기·접기)', terms(d))}
  </div>`;
}

/** 한눈에 보기의 이 칸 */
export function cfaOverviewCard(survey, surveys, href) {
  const head = `<div class="section-head"><h2 id="ov-cfa" class="section-title">설문 구조(CFA)</h2><a class="button button--ghost button--small" href="${href}">자세히 보기</a></div>`;
  const d = cfaData(survey, surveys, 'all');
  if (!usable(d)) return `<article class="panel an-card" aria-labelledby="ov-cfa">${head}<p class="empty-text">계산할 설문 응답이 없습니다.</p></article>`;
  const v = overall(d);
  const top = WHEN.map(([w, l]) => ({ p: maxPair(d, w), l })).filter((x) => x.p).sort((a, b) => b.p.r - a.p.r)[0];
  return `<article class="panel an-card" aria-labelledby="ov-cfa">${head}
    <p class="dash-card__answer">${escapeHtml(`${headline(d, v)}${top ? ` 가장 많이 겹치는 영역은 ${top.l} ${top.p.a}와 ${top.p.b}(요인 상관 ${n2(top.p.r)})입니다.` : ''}`)}</p>
    ${explainFold(paperNote('cfa', 'overviewNote', d), '이 칸 풀어 읽기: 무엇을 보여 주나요?')}
    ${findings(WHEN.filter(([w]) => d[w].four.ok).map(([w, l]) => ({ kicker: `${l} 설문 (${d[w].n}명)`, value: `CFI ${n2(d[w].four.cfi)}`, text: `RMSEA ${n3(d[w].four.rmsea)}, SRMR ${n3(d[w].four.srmr)}${d[w].four.improper ? ', 부적절한 해' : ''}`, tone: fitGrade(FIT_RULES[0], d[w].four.cfi) === 'poor' ? 'weak' : 'info' })))}
    <p class="meta">학생 수가 적어 참고용입니다. 영역별 결과를 얼마나 조심해서 읽을지 알려 줍니다.</p>
  </article>`;
}

/** 결과표 CSV: 적합도, 적재량, 요인 상관, 신뢰도(학생별 값은 넣지 않음) */
export function cfaCsv(survey, surveys) {
  const head = ['응답 고르기', '시점', '구분', '이름', '값1', '값2', '값3', '값4', '설명'];
  const out = [];
  CFA_SETS.forEach((set) => {
    const d = cfaData(survey, surveys, set.id);
    if (!d) return;
    WHEN.forEach(([w, l]) => {
      const x = d[w];
      [['4요인', x.four], ['1요인', x.one]].forEach(([name, f]) => {
        if (f?.ok) out.push([set.label, l, '적합도', name, f.chi2, f.df, f.cfi, f.rmsea, `학생 ${x.n}명, p ${f.pvalue}, TLI ${f.tli}, SRMR ${f.srmr}, RMSEA 90% ${f.rmseaLo}~${f.rmseaHi}, AIC ${f.aic}, BIC ${f.bic}, ${f.improper ? '부적절한 해' : '정상'}`]);
      });
      if (x.four.ok) {
        x.four.loadings.forEach((ld) => out.push([set.label, l, '적재량', d.items[ld.item].name, ld.std, ld.est, ld.se, ld.r2, `영역 ${d.factors[ld.factor].name}; 값: 표준화, 비표준화, 표준오차, R²`]));
        pairsOf(d, w).forEach((p) => out.push([set.label, l, '요인 상관', `${p.a} ↔ ${p.b}`, p.r, p.se, '', '', '값: 상관, 표준오차']));
      }
      x.rel.forEach((r) => out.push([set.label, l, '신뢰도', r.name, r.alpha, r.omega, r.ave, r.meanR, '값: α, ω, AVE, 문항 평균 상관']));
    });
  });
  return toCsv([head, ...out.map((r) => r.map((v) => (typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : '') : v ?? '')))]);
}
