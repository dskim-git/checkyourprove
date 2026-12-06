// 연구 분석 > 채점 품질 (2026-12-06 개편)과 "한눈에 보기"의 이 칸.
// 계산은 services/paperQualityStats.js. 채점 결과를 견주기만 하고 점수는 바꾸지 않으며, 화면과 CSV에는 연구 번호만 쓴다. 저장하거나 보내지 않는다.
// 채점자 2·3은 차시를 모르는 블라인드 채점이고, 채점자 1은 차시를 알고 AI 채점을 볼 수 있었다.

import { paperProblem } from '../../data/paperStudy.js';
import { toCsv } from '../../services/paperAnalysis.js';
import { agreement, aiQuality, biasGroups, drift, kappaWord, PAIRS, pairRows, progress, raterLabel, READING_STATES, readingQuality, recheck } from '../../services/paperQualityStats.js';
import { pText } from '../../services/paperSurveyStats.js';
import { columns } from '../../ui/charts.js';
import { notice } from '../../ui/components.js';
import { choiceChips, dashCard, dashTable, explainFold, findings, foldTable, forest, glossary, jumpBar, pairPlot, percentText, rateBars, signedNum, stackedBars, stageDots } from '../../ui/dashboard.js';
import { escapeHtml } from '../../ui/dom.js';
import { statementHtml } from '../../ui/mathText.js';
import { reviewHref } from './paperParts.js';
import { paperNote } from './paperNotes.js';

const n1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–');
const n2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');
const s1 = (v) => (Number.isFinite(v) ? signedNum(v, 1) : '–');
const share = (k, n) => (n ? `${Math.round((k / n) * 100)}%` : '–');
const of = (k, n) => (n ? `${share(k, n)} (${k}/${n})` : '해당 없음');
const who = (p) => `채점자 ${p.a.slice(1)}·${p.b.slice(1)}`;
const ga = (p) => (p.b === 'r2' ? '가' : '이');
const iga = (id) => (id === 'r2' ? '가' : '이');
const short = (id) => raterLabel(id).replace(' (블라인드)', '');
const link = (id, text) => `<a href="${reviewHref(id)}">${escapeHtml(text)}</a>`;
const itemName = (r) => `${r.code} ${r.stage}차시 명제 ${r.prop}`;
const READING_LEVELS = READING_STATES.map((s) => ({ label: s.label, mark: '', tone: s.tone }));

function toolbar(view) {
  return `<div class="dash-toolbar dash-toolbar--start">
      ${choiceChips({ name: 'pair', legend: '견줄 채점자', value: view.pair, options: PAIRS.map((p) => ({ id: p.id, label: p.label })) })}
      ${choiceChips({ name: 'prop', legend: '명제', value: String(view.prop), options: [['all', '1~3 모두'], ['1', '명제 1'], ['2', '명제 2'], ['3', '명제 3']].map(([id, label]) => ({ id, label })) })}
      ${choiceChips({ name: 'klass', legend: '반', value: view.klass, options: [['all', '전체'], ['9', '9반'], ['10', '10반']].map(([id, label]) => ({ id, label })) })}
    </div>
    <div class="dash-toolbar">
      <p class="meta">채점자 2·3은 차시를 모르고 채점한 블라인드 채점이고, 채점자 1은 차시를 알고 AI 채점을 볼 수 있었습니다. 여기서는 점수를 견주기만 하고 바꾸지 않습니다.</p>
      <div class="actions actions--start"><button type="button" class="button button--ghost button--small" data-action="quality-csv">결과표 CSV</button><button type="button" class="button button--ghost button--small" data-action="quality-recheck-csv">다시 볼 증명 CSV</button><button type="button" class="button button--ghost button--small" data-jump="qc-terms">용어 설명 보기</button></div>
    </div>
    ${view.prop === 'all' ? '' : `<p class="proposition__statement paper-statement">${statementHtml(paperProblem(view.prop).statement)}</p>`}`;
}

export function qualityData(all, view) {
  const items = all.filter((i) => (view.prop === 'all' || i.prop === view.prop) && (view.klass === 'all' || String(Number(i.class)) === view.klass));
  const pair = PAIRS.find((p) => p.id === view.pair) ?? PAIRS[0];
  const rows = pairRows(items, pair.a, pair.b);
  return { items, pair, rows, ag: agreement(rows), bias: pair.a === 'r1' ? biasGroups(rows) : null, pg: progress(items), ai: aiQuality(items), rd: readingQuality(items), re: recheck(rows), dr: drift(items) };
}

const kappaCell = (k) => (k == null ? '–' : `${n2(k)} <span class="dz-sub">${kappaWord(k)}</span>`);
const headline = (d) => `${d.pg.raters.map((r) => `${short(r.id)}${iga(r.id)} ${r.n}개`).join(', ')}를 채점했고, ${who(d.pair)}${ga(d.pair)} 함께 채점한 증명은 ${d.ag.n}개입니다.`;

function hero(d) {
  const { ag, pg, ai } = d;
  const chips = [
    ['채점을 끝낸 증명 (채점자 1)', `${pg.raters[0].n}개`, `${pg.items}개 중 · 답 확인까지 끝낸 것 ${pg.done}개`],
    [`${who(d.pair)}${ga(d.pair)} 함께 채점`, `${ag.n}개`, ag.n ? `합계가 1점 이내인 증명 ${percentText(ag.near)}` : '함께 채점한 증명이 없음'],
    ['합계 점수 차이의 평균(절댓값)', ag.meanAbs == null ? '–' : `${n1(ag.meanAbs)}점`, ag.bias == null ? '' : `${short(d.pair.a)}가 ${short(d.pair.b)}보다 평균 ${s1(ag.bias)}점`],
    ['AI 제안과 확정 점수가 같은 증명', ai.n ? percentText(ai.after.exact) : '–', ai.n ? `AI 제안을 받은 증명 ${ai.n}개 중(합계 기준)` : 'AI 채점 제안을 받은 증명이 없음'],
  ];
  return `<section class="panel dash-hero" aria-labelledby="qc-hero">
    <h2 id="qc-hero" class="dash-hero__title">${escapeHtml(headline(d))}</h2>
    <div class="dash-hero__body"><div class="dash-hero__main"><span class="dash-hero__eyebrow">${escapeHtml(who(d.pair))}의 합계 점수가 같은 비율</span>
        <span class="dash-hero__value"><span>${ag.n ? percentText(ag.exact) : '–'}</span></span>
        <span class="dash-hero__eyebrow">${ag.n ? `ICC ${ag.icc == null ? '–' : n2(ag.icc)}${ag.icc == null ? '' : ` (${kappaWord(ag.icc)})`}` : '두 채점자가 모두 채점한 증명이 생기면 나옵니다'}</span></div>
      <dl class="dash-hero__chips">${chips.map(([k, v, sub]) => `<div><dt>${escapeHtml(k)}</dt><dd><b>${escapeHtml(v)}</b><span>${escapeHtml(sub)}</span></dd></div>`).join('')}</dl>
    </div>
    <p class="dash-hero__why">점수는 채점자의 판단이며 정답이 아닙니다. 일치도가 낮으면 채점 기준 설명을 다듬거나 다시 채점할 증명을 찾아보세요.</p>
  </section>`;
}

function highlights(d) {
  const { ag, ai, rd } = d;
  const ranked = ag.criteria.filter((c) => c.kappa != null || c.exact != null).sort((a, b) => (b.exact ?? -1) - (a.exact ?? -1));
  const best = ranked[0];
  const worst = ranked.at(-1);
  return findings([
    ag.n ? { kicker: '가장 잘 일치한 채점 기준', value: best.title, text: `점수가 같은 비율 ${percentText(best.exact)} · 가중 카파 ${n2(best.kappa)}`, tone: 'up' } : { kicker: '가장 잘 일치한 채점 기준', value: '–', text: '두 채점자가 함께 채점한 증명이 없습니다.', tone: 'info' },
    ag.n ? { kicker: '가장 일치하지 않은 채점 기준', value: worst.title, text: `점수가 같은 비율 ${percentText(worst.exact)} · 가중 카파 ${n2(worst.kappa)}. 기준 설명을 다듬을 후보입니다.`, tone: worst.exact < 0.6 ? 'weak' : 'info' } : { kicker: '가장 일치하지 않은 채점 기준', value: '–', text: '', tone: 'info' },
    ai.beforeN ? { kicker: 'AI를 본 뒤 AI 쪽으로 옮긴 점수', value: ai.moved ? share(ai.toward, ai.moved) : '–', text: `AI를 보기 전 점수가 남은 ${ai.beforeN}개 중 점수를 바꾼 것은 ${ai.moved}개이고, 그 가운데 ${ai.toward}개가 AI 합계에 가까워졌습니다.`, tone: ai.moved && ai.toward / ai.moved > 0.7 ? 'weak' : 'info' } : { kicker: 'AI 제안의 영향', value: '–', text: 'AI를 보기 전 점수가 남은 증명이 없습니다.', tone: 'info' },
    rd.n ? { kicker: 'AI 판독이 그대로 맞은 증명', value: percentText(rd.all.exact), text: `확인한 판독 ${rd.n}개 중. 수식·논리가 달라진 것 ${rd.math.length}개`, tone: rd.math.length ? 'weak' : 'up' } : { kicker: 'AI 판독', value: '–', text: '판독을 확인한 증명이 없습니다.', tone: 'info' },
  ]);
}

function progressBox(d) {
  const { pg } = d;
  const r1 = pg.raters[0];
  const percent = r1.total ? Math.round((r1.n / r1.total) * 100) : 0;
  return `<section class="panel dash-coverage" aria-labelledby="qc-cov">
    <h2 id="qc-cov" class="dash-coverage__title">채점 진행: 증명 ${r1.total}개 중 채점자 1이 ${r1.n}개 (${percent}%)</h2>
    <div class="dash-coverage__bar" role="img" aria-label="증명 ${r1.total}개 중 ${r1.n}개 채점"><span style="width:${percent}%"></span></div>
    <p class="meta">채점자 2는 ${pg.raters[1].n}개, 채점자 3은 ${pg.raters[2].n}개를 채점했습니다. 답을 확인한 활동지는 ${pg.confirmed}개입니다. 일치도는 두 채점자가 모두 채점을 끝낸 증명으로만 계산합니다.</p>
  </section>`;
}

// ── 질문 카드 ──
function progressCard(d) {
  const { pg } = d;
  const days = pg.days.slice(-14);
  const answer = `채점자 1이 ${pg.raters[0].n}개, 채점자 2가 ${pg.raters[1].n}개, 채점자 3이 ${pg.raters[2].n}개를 채점했습니다(전체 ${pg.items}개). ${pg.days.length ? `채점자 1이 채점한 날은 ${pg.days.length}일입니다.` : ''}`;
  return dashCard({
    id: 'qc-progress', note: paperNote('quality', 'progressNote', d),
    question: '채점은 어디까지 됐나?',
    answer,
    body: `${rateBars({ title: '채점자별로 채점한 증명', series: [{ key: 'v', label: '채점을 끝낸 증명', tone: 'a' }], rows: pg.raters.map((r) => ({ label: r.label, values: { v: { k: r.n, n: r.total } } })) })}
      ${dashTable(['차시', '명제 1', '명제 2', '명제 3'], pg.cells.map((c) => ({ head: `${c.stage}차시`, cells: c.props.map((p) => `${p.graded}/${p.n} <span class="dz-sub">블라인드도 채점 ${p.both}개</span>`) })), '차시와 명제별 채점 수')}
      ${days.length ? columns({ title: '채점자 1이 날짜별로 채점한 증명 수', note: '채점 시각이 남은 증명만 셉니다. 최근 14일입니다.', bins: days.map((x) => ({ label: x.day.slice(5).replace('-', '/'), full: x.day, count: x.count, tip: `${x.day}: ${x.count}개` })), axisLabel: '채점한 날', unit: '개' }) : ''}`,
  });
}

function agreeCard(d) {
  const { ag, pair } = d;
  if (!ag.n) return dashCard({ id: 'qc-agree', note: paperNote('quality', 'agreeNote', d), question: '두 채점자는 얼마나 같게 채점했나?', answer: `${who(pair)}${ga(pair)} 모두 채점을 끝낸 증명이 아직 없습니다. 위에서 다른 채점자 쌍을 고르거나, 블라인드 채점을 더 진행해 주세요.`, body: '' });
  const answer = `${who(pair)}의 합계 점수가 같은 증명은 ${of(Math.round(ag.exact * ag.n), ag.n)}이고, 1점 이내는 ${percentText(ag.near)}입니다. 합계 차이의 평균(절댓값)은 ${n1(ag.meanAbs)}점이며, 한쪽이 평균 ${s1(ag.bias)}점 ${ag.bias >= 0 ? '높게' : '낮게'} 채점했습니다(${short(pair.a)} − ${short(pair.b)}). ICC는 ${ag.icc == null ? '계산할 수 없음' : `${n2(ag.icc)}(${kappaWord(ag.icc)})`}입니다.`;
  const exactRows = ag.criteria.filter((c) => c.n).map((c) => ({ label: c.title, sub: `${c.max}점 만점 · 가중 카파 ${n2(c.kappa)}`, values: { v: { k: Math.round(c.exact * c.n), n: c.n } } }));
  return dashCard({
    id: 'qc-agree', note: paperNote('quality', 'agreeNote', d),
    question: '두 채점자는 얼마나 같게 채점했나?',
    answer,
    body: `${pairPlot({ title: `합계 점수: ${short(pair.a)}와 ${short(pair.b)}`, note: '점 하나(숫자는 겹친 증명 수)가 증명입니다. 대각선 위쪽은 가로쪽 채점자보다 세로쪽 채점자가 높게 채점한 증명입니다.', points: ag.points, low: 0, high: 10, xName: short(pair.a), yName: short(pair.b), measure: '합계', words: { up: `${short(pair.b)}${iga(pair.b)} 높음`, down: `${short(pair.a)}${iga(pair.a)} 높음`, legend: [`${short(pair.b)}${iga(pair.b)} 높음`, '같음', `${short(pair.a)}${iga(pair.a)} 높음`], change: `${short(pair.b)} − ${short(pair.a)}` } })}
      ${rateBars({ title: '채점 기준별로 점수가 같은 비율', series: [{ key: 'v', label: '점수가 같음', tone: 'a' }], rows: exactRows })}
      ${dashTable(['채점 기준', '증명 수', '점수가 같은 비율', '가중 카파', `평균 차이(${short(pair.a)} − ${short(pair.b)})`], ag.criteria.map((c) => ({ head: c.title, cells: [`${c.n}개`, percentText(c.exact), kappaCell(c.kappa), s1(c.bias)] })), '채점 기준별 일치도')}
      ${dashTable(['합계 점수의 일치', '값'], [
        { head: 'ICC (절대 일치)', cells: [ag.icc == null ? '–' : `${n2(ag.icc)} <span class="dz-sub">${ag.iccCi.lo == null ? kappaWord(ag.icc) : `95% 구간 ${n2(ag.iccCi.lo)} ~ ${n2(ag.iccCi.hi)}`}</span>`] },
        { head: '순위 상관 ρ', cells: [n2(ag.rho)] },
        { head: `평균 차이 (${short(pair.a)} − ${short(pair.b)})`, cells: [`${s1(ag.bias)}점 <span class="dz-sub">${ag.biasCi.lo == null ? '' : `95% 구간 ${s1(ag.biasCi.lo)} ~ ${s1(ag.biasCi.hi)}`}</span>`] },
        { head: '차이의 95% 범위(블랜드–알트먼)', cells: [ag.limits ? `${s1(ag.limits[0])} ~ ${s1(ag.limits[1])}점` : '–'] },
        { head: '대응표본 t 검정 p / 윌콕슨 p', cells: [`${pText(ag.t?.p)} / ${pText(ag.w?.p)}`] },
      ], '합계 점수의 일치')}
      ${dashTable(['채점자가 함께 기록한 것', '증명 수', '같은 비율', '카파'], [
        { head: '완성도', cells: [`${ag.completeness.n}개`, percentText(ag.completeness.exact), kappaCell(ag.completeness.kappa)] },
        { head: '실제로 쓴 증명법("판단 어려움" 제외)', cells: [`${ag.method.n}개`, percentText(ag.method.exact), kappaCell(ag.method.kappa)] },
      ], '완성도와 증명법의 일치')}
      <p class="meta">합계가 같아도 기준별 점수는 다를 수 있습니다. 점수가 대부분 한 값이면 카파가 낮게 나오거나 계산되지 않을 수 있습니다. 같은 사람이 두 자리에서 채점했다면 채점자 간 일치도가 아니라 같은 사람의 채점이 얼마나 일관적인지(채점자 내 일치도)를 뜻합니다.</p>`,
  });
}

function biasCard(d) {
  const { bias, pair } = d;
  if (!bias) return dashCard({ id: 'qc-bias', note: paperNote('quality', 'biasNote', d), question: '차시와 AI 채점을 알고 채점한 영향은?', answer: '위에서 채점자 1과 블라인드 채점자의 쌍(채점자 1·2 또는 1·3)을 고르면 볼 수 있습니다.', body: '' });
  const rows = [...bias.stages, ...bias.ai, ...bias.props].filter((g) => g.n);
  if (!rows.length) return dashCard({ id: 'qc-bias', note: paperNote('quality', 'biasNote', d), question: '차시와 AI 채점을 알고 채점한 영향은?', answer: `${who(pair)}${ga(pair)} 함께 채점한 증명이 없습니다.`, body: '' });
  const stageRows = bias.stages.filter((g) => g.n);
  const clear = rows.filter((g) => g.lo != null && (g.lo > 0 || g.hi < 0));
  const answer = `채점자 1이 블라인드 채점자보다 높게 채점한 정도(1 − ${short(pair.b)})는 ${stageRows.map((g) => `${g.label} ${s1(g.mean)}점`).join(', ')}입니다.${clear.length ? ` 95% 구간이 0을 지나지 않는 것: ${clear.map((g) => `${g.label}(${s1(g.mean)})`).join(', ')}.` : ' 구간이 0을 지나지 않는, 분명한 차이는 없습니다.'}`;
  const toRow = (g) => ({ label: g.label, sub: `증명 ${g.n}개`, value: g.mean, lo: g.lo, hi: g.hi, clear: g.lo != null && (g.lo > 0 || g.hi < 0) });
  return dashCard({
    id: 'qc-bias', note: paperNote('quality', 'biasNote', d),
    question: '차시와 AI 채점을 알고 채점한 영향은?',
    answer,
    body: `${forest({ title: `채점자 1 − ${short(pair.b)}의 합계 점수 평균 차이와 95% 구간`, note: '+이면 차시를 알고 채점한 채점자 1이 더 높게 채점했습니다. 구간은 증명을 다시 뽑아 구했고, 증명이 3개보다 적으면 그리지 않습니다.', rows: rows.map(toRow), digits: 1, left: '← 채점자 1이 낮음', right: '채점자 1이 높음 →', zeroName: '차이 없음' })}
      ${dashTable(['묶음', '증명 수', '채점자 1 평균', `${short(pair.b)} 평균`, '평균 차이'], rows.map((g) => ({ head: g.label, cells: [`${g.n}개`, n1(g.a), n1(g.b), `<b>${s1(g.mean)}</b>`] })), '채점자 1과 블라인드 채점자의 평균')}
      <p class="meta">차시마다 차이가 다르면 차시를 알고 채점한 영향이 있을 수 있습니다. 다만 두 채점자가 모두 채점한 증명이 서로 다른 학생·명제일 수 있고, 같은 차이가 채점자의 엄격함 차이일 수도 있습니다. 블라인드 채점을 늘려 같은 증명으로 견주어 보세요.</p>`,
  });
}

function aiCard(d) {
  const { ai } = d;
  if (!ai.n) return dashCard({ id: 'qc-ai', note: paperNote('quality', 'aiNote', d), question: 'AI 채점 제안은 얼마나 맞았고, 점수에 영향을 줬나?', answer: 'AI 채점 제안을 받고 채점을 끝낸 증명이 아직 없습니다.', body: '' });
  const a = ai.after;
  const answer = `AI 제안의 합계가 확정한 점수와 같은 증명은 ${of(Math.round(a.exact * a.n), a.n)}, 1점 이내는 ${percentText(a.near)}이고 평균 ${s1(a.bias)}점(AI − 확정)입니다.${ai.beforeN ? ` AI를 보기 전 점수를 남긴 ${ai.beforeN}개에서는 보기 전 점수와 AI가 같은 증명이 ${share(ai.sameAsAi.before, ai.sameAsAi.n)}, 확정 점수와 AI가 같은 증명이 ${share(ai.sameAsAi.after, ai.sameAsAi.n)}로 ${ai.sameAsAi.after > ai.sameAsAi.before ? '늘었습니다' : ai.sameAsAi.after < ai.sameAsAi.before ? '줄었습니다' : '같습니다'}.` : ''}`;
  const rowsAgree = [{ label: '합계가 같음', values: { a: { k: Math.round(a.exact * a.n), n: a.n }, b: ai.before.n ? { k: Math.round(ai.before.exact * ai.before.n), n: ai.before.n } : { k: 0, n: 0 } } }, { label: '합계가 1점 이내', values: { a: { k: Math.round(a.near * a.n), n: a.n }, b: ai.before.n ? { k: Math.round(ai.before.near * ai.before.n), n: ai.before.n } : { k: 0, n: 0 } } }];
  return dashCard({
    id: 'qc-ai', note: paperNote('quality', 'aiNote', d),
    question: 'AI 채점 제안은 얼마나 맞았고, 점수에 영향을 줬나?',
    answer,
    body: `${rateBars({ title: 'AI 제안과 선생님 점수가 얼마나 같은가', note: `확정한 점수는 AI 제안을 본 뒤의 점수입니다. 보기 전 점수는 처음 AI를 보기 전에 고른 점수가 온전히 남은 ${ai.beforeN}개로 셉니다(AI 제안 ${ai.n}개 중).`, series: [{ key: 'a', label: 'AI 제안 ↔ 확정한 점수', tone: 'a' }, { key: 'b', label: 'AI 제안 ↔ AI를 보기 전 점수', tone: 'b' }], rows: rowsAgree })}
      ${ai.moved ? rateBars({ title: 'AI를 본 뒤 점수를 바꾼 증명', note: `AI를 보기 전 점수가 남은 증명 ${ai.beforeN}개 중 합계를 바꾼 ${ai.moved}개입니다.`, series: [{ key: 'v', label: '바꾼 증명', tone: 'a' }], rows: [{ label: '바꾼 증명 중 AI 합계에 가까워짐', values: { v: { k: ai.toward, n: ai.moved } } }, { label: 'AI를 본 뒤 점수를 바꿈', values: { v: { k: ai.moved, n: ai.beforeN } } }] }) : ''}
      ${pairPlot({ title: 'AI 제안의 합계와 확정한 합계', points: ai.points, low: 0, high: 10, xName: 'AI 제안', yName: '확정', measure: '합계', note: '점 하나(숫자는 겹친 증명 수)가 증명입니다. 대각선 위쪽은 확정한 점수가 AI 제안보다 높은 증명입니다.', words: { up: '확정이 높음', down: 'AI가 높음', legend: ['확정이 높음', '같음', 'AI가 높음'], change: '확정 − AI' } })}
      ${dashTable(['채점 기준', 'AI와 확정이 같음', 'AI와 보기 전 점수가 같음'], ai.criteria.map((c) => ({ head: c.title, cells: [of(c.after.k, c.after.n), of(c.before.k, c.before.n)] })), '채점 기준별 AI 일치')}
      ${dashTable(['AI 모델', '제안 수', '낱말 규칙으로 대신한 것', '합계가 확정과 같음', '평균 차이(AI − 확정)'], ai.byModel.map((m) => ({ head: m.model, cells: [`${m.n}개`, `${m.fallback}개`, percentText(m.exact), s1(m.bias)] })), '모델별 AI 제안')}
      ${dashTable(['AI가 함께 낸 것', '증명 수', '확정과 같은 비율', '카파'], [{ head: '완성도', cells: [`${ai.completeness.n}개`, percentText(ai.completeness.exact), kappaCell(ai.completeness.kappa)] }, { head: '실제로 쓴 증명법', cells: [`${ai.method.n}개`, percentText(ai.method.exact), kappaCell(ai.method.kappa)] }], 'AI가 함께 낸 완성도와 증명법')}
      <p class="meta">AI 제안을 본 뒤 확정한 점수는 제안의 영향을 받았을 수 있어, AI가 얼마나 정확한지는 보기 전 점수와 견주어야 합니다. 연구 분석에는 AI 제안이 아니라 확정한 점수만 씁니다.</p>`,
  });
}

function readingCard(d) {
  const { rd } = d;
  if (!rd.n) return dashCard({ id: 'qc-reading', note: paperNote('quality', 'readingNote', d), question: 'AI 판독은 얼마나 맞았나?', answer: '판독을 확인하고 채점을 끝낸 증명이 아직 없습니다.', body: '' });
  const answer = `AI가 읽은 글이 그대로 맞은 증명은 ${of(rd.all.counts[0], rd.n)}, 글자만 다른 증명은 ${share(rd.all.counts[1], rd.n)}, 수식·논리가 달라진 증명은 ${share(rd.all.counts[2], rd.n)}(${rd.all.counts[2]}개)입니다.`;
  const rows = [rd.all, ...rd.stages, ...rd.props];
  return dashCard({
    id: 'qc-reading', note: paperNote('quality', 'readingNote', d),
    question: 'AI 판독은 얼마나 맞았나?',
    answer,
    body: `${stackedBars({ title: '판독 확인 결과(%)', note: '채점을 끝내고 판독을 확인한 증명의 처음 판독 글을 기준으로 선생님이 고른 결과입니다.', levels: READING_LEVELS, wide: true, groups: [{ label: '판독 결과', rows: rows.filter((r, i) => i === 0 || r.n).map((r) => ({ label: r.label, shares: r.shares, counts: r.counts, value: percentText(r.exact), sub: `${r.n}개` })) }] })}
      <p class="meta">채점을 끝낸 증명은 모두 판독 결과를 골랐습니다. 답을 확인하지 않은 활동지는 ${rd.unconfirmed}개이고, 그 가운데 판독이 애매하다고 표시된 칸이 남은 활동지는 ${rd.uncertain}개입니다.</p>
      ${rd.math.length ? `${foldTable(`수식·논리가 달라진 증명 ${rd.math.length}개 보기`, dashTable(['증명', '차시', '명제'], rd.math.map((m) => ({ head: m.code, cells: [`${m.stage}차시`, `명제 ${m.prop}`] })), '수식·논리가 달라진 증명'))}<p class="meta">AI가 읽은 글의 수식이 바뀐 증명은 점수에도 영향을 줄 수 있어 원본과 견주어 다시 확인하세요.</p>` : ''}`,
  });
}

function recheckCard(d) {
  const { re, pair, ag } = d;
  const answer = ag.n ? `${who(pair)}의 합계가 3점 이상 다르거나 어느 기준이 2점 이상 다른 증명은 ${re.length}개입니다(함께 채점한 ${ag.n}개 중 ${share(re.length, ag.n)}).` : '두 채점자가 함께 채점한 증명이 없어 다시 살펴볼 증명을 고를 수 없습니다.';
  return dashCard({
    id: 'qc-recheck', note: paperNote('quality', 'recheckNote', d),
    question: '다시 살펴볼 증명은?',
    answer,
    body: re.length ? `<div class="table-wrap" role="region" aria-label="다시 살펴볼 증명" tabindex="0"><table class="data-table data-table--compact dash-table">
        <thead><tr>${['증명', `${short(pair.a)} 합계`, `${short(pair.b)} 합계`, '차이', '2점 이상 다른 기준'].map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead>
        <tbody>${re.slice(0, 30).map((r) => `<tr><th scope="row">${link(r.id, itemName(r))}</th><td class="num">${n1(r.ta)}</td><td class="num">${n1(r.tb)}</td><td class="num"><b>${s1(r.diff)}</b></td><td class="num">${escapeHtml(r.crit.join(', ') || '–')}</td></tr>`).join('')}</tbody></table></div>
      <p class="meta">차이가 큰 순서로 최대 30개를 보입니다(전체는 "다시 볼 증명 CSV"). 증명 이름을 누르면 채점 화면으로 갑니다. 어느 채점이 맞는지는 원본을 보고 판단하세요.</p>` : '',
  });
}

function driftCard(d) {
  const { dr } = d;
  if (!dr.parts.length) return dashCard({ id: 'qc-drift', note: paperNote('quality', 'driftNote', d), question: '채점이 시간에 따라 달라졌나?', answer: `채점 시각이 남은 증명이 ${dr.n}개라 아직 나눠 볼 수 없습니다(12개부터).`, body: '' });
  const [a, , c] = dr.parts;
  const answer = `채점자 1이 채점한 ${dr.n}개를 채점한 순서대로 셋으로 나눈 평균 합계는 ${dr.parts.map((p) => `${n1(p.mean)}점`).join(' → ')}입니다(마지막이 처음보다 ${s1(c.mean - a.mean)}점).`;
  return dashCard({
    id: 'qc-drift', note: paperNote('quality', 'driftNote', d),
    question: '채점이 시간에 따라 달라졌나?',
    answer,
    body: `${stageDots({ title: '채점한 순서별 평균 합계(차시별)', note: '차시마다 따로 평균했습니다. 한 줄에 점이 없으면 그 시기에 그 차시를 채점하지 않은 것입니다.', rows: dr.parts.map((p) => ({ label: p.label, sub: `${p.n}개`, values: p.v })), high: 10, delta: false })}
      ${dashTable(['', '채점한 증명', '1차시 평균', '2차시 평균', '3차시 평균'], dr.parts.map((p) => ({ head: p.label, cells: [`${p.n}개`, ...[1, 2, 3].map((n) => (p.counts[n] ? `${n1(p.v[n])} <span class="dz-sub">${p.counts[n]}개</span>` : '–'))] })), '채점 순서별 평균')}
      <p class="meta">채점 순서가 차시·명제·학생 순서와 겹쳐 있으면 점수 차이가 채점 기준의 변화인지 증명의 차이인지 가르기 어렵습니다. 같은 차시끼리 시기에 따라 크게 달라졌는지만 참고하세요.</p>`,
  });
}

function terms(d) {
  const { ag } = d;
  return [
    { name: '블라인드 채점', mean: '증명 칸만 잘라 차시를 알 수 없게 하고 채점한 것입니다(채점자 2·3). 채점자 1은 차시와 연구 번호를 알고 채점했고 AI 채점을 볼 수 있었습니다.', read: '채점자 1과 블라인드 채점자의 점수 차이는 차시를 알고 채점한 영향을 가늠하는 단서입니다.', here: '' },
    { name: '점수가 같은 비율', mean: '두 채점자가 같은 점수를 준 증명의 비율입니다(합계 또는 채점 기준 하나).', read: '기준의 점수 단계가 적을수록(0점·1점) 우연히 같을 가능성이 커서 카파와 함께 봅니다.', here: ag.n ? `합계가 같은 비율은 ${percentText(ag.exact)}입니다.` : '' },
    { name: '가중 카파', mean: '우연히 같아질 몫을 빼고, 점수가 가까울수록 더 같다고 보는(이차 가중) 일치도입니다. 한 점수로만 몰려 있으면 계산할 수 없습니다.', read: '대략 0.8 이상 매우 높음, 0.6~0.8 높음, 0.4~0.6 보통, 0.2~0.4 낮음, 그 아래 아주 낮음이라 부르는 어림 기준입니다.', here: '' },
    { name: 'ICC (집단 내 상관)', mean: '증명마다 두 채점자의 합계가 얼마나 같은지(절대 일치)를 한 숫자로 나타냅니다. 여기서는 두 채점자를 무작위로 뽑았다고 보는 방식(ICC 2,1)입니다.', read: '1에 가까울수록 같고, 0이면 증명의 차이를 채점으로 구별하지 못한 것입니다.', here: ag.icc == null ? '' : `ICC는 ${n2(ag.icc)}입니다.` },
    { name: '평균 차이와 95% 범위', mean: '한 채점자가 다른 채점자보다 평균 몇 점 높게 채점했는지(편향)와, 증명을 다시 뽑아 구한 구간입니다. 블랜드–알트먼 범위는 차이의 평균 ± 1.96×표준편차로, 대부분의 증명에서 두 채점의 차이가 놓이는 범위입니다.', read: '평균 차이가 0에서 멀면 한 채점자가 더 후하거나 엄격합니다.', here: ag.bias == null ? '' : `평균 차이는 ${s1(ag.bias)}점입니다.` },
    { name: '코헨 카파 (완성도·증명법)', mean: '점수가 아닌 범주(완성·일부·시도 없음, 실제 증명법)를 우연히 같아질 몫을 빼고 견준 일치도입니다.', read: '점수의 가중 카파와 같은 어림 기준으로 읽습니다.', here: '' },
    { name: 'AI 제안, 확정, 보기 전 점수', mean: 'AI 제안은 AI가 낸 기준별 점수이고, 확정은 선생님이 최종으로 정한 점수, 보기 전 점수는 처음 AI 제안을 보기 전에 선생님이 고른 점수입니다.', read: '보기 전 점수와 AI가 같은 비율과 확정 점수와 AI가 같은 비율을 견주면, 선생님이 AI를 따라갔는지(앵커링)를 가늠할 수 있습니다.', here: '' },
    { name: '판독 확인', mean: 'AI가 읽은 손글씨 글(처음 판독)을 선생님이 원본과 견주어 고른 결과입니다: 그대로 맞음, 글자만 다름, 수식·논리가 달라짐.', read: '수식·논리가 달라진 판독은 채점에도 영향을 줄 수 있어 원본으로 다시 확인합니다.', here: '' },
  ];
}

const CAUTION = '일치도는 채점 결과를 견준 것이며, 점수가 정답은 아닙니다. 채점자 1은 차시를 알고 AI 채점을 볼 수 있었기 때문에 블라인드 채점자와의 차이에는 채점자의 엄격함 차이와 알고 채점한 영향이 섞여 있습니다. 함께 채점한 증명이 적으면 일치도와 구간이 크게 흔들리고, 채점이 늘면 값이 바뀝니다. 이 화면은 점수를 바꾸지 않습니다.';

/** 채점 품질 탭 */
export function qualitySection(all, view) {
  const d = qualityData(all, view);
  const title = `<h2 id="pa-quality" class="visually-hidden">채점 품질${view.prop === 'all' ? '' : `, 명제 ${view.prop}`}</h2>`;
  if (!d.items.length) return `<div class="dash">${title}${toolbar(view)}${notice('eye', '조건에 맞는 증명이 없습니다', '반이나 명제 조건을 바꿔 보세요.')}</div>`;
  return `<div class="dash">${title}
    ${toolbar(view)}
    ${hero(d)}
    ${d.ag.n && d.ag.n < 20 ? notice('warn', `함께 채점한 증명이 ${d.ag.n}개입니다`, '함께 채점한 증명이 적어 일치도와 구간이 크게 흔들립니다. 블라인드 채점이 늘면 값이 바뀝니다.') : ''}
    ${highlights(d)}
    ${progressBox(d)}
    ${jumpBar([['qc-progress', '채점 진행'], ['qc-agree', '채점자 일치도'], ['qc-bias', '알고 채점한 영향'], ['qc-ai', 'AI 채점 제안'], ['qc-reading', 'AI 판독'], ['qc-recheck', '다시 볼 증명'], ['qc-drift', '시간에 따른 변화'], ['qc-terms', '용어 설명']])}
    ${progressCard(d)}
    ${agreeCard(d)}
    ${biasCard(d)}
    ${aiCard(d)}
    ${readingCard(d)}
    ${recheckCard(d)}
    ${driftCard(d)}
    ${notice('eye', '결과를 읽을 때 주의할 점', CAUTION)}
    ${glossary('qc-terms', '용어 설명: 이 숫자들은 무엇을 뜻하나요? (눌러서 열기·접기)', terms(d))}
  </div>`;
}

/** 한눈에 보기의 이 칸(반 조건을 따르고 명제는 모두) */
export function qualityOverviewCard(all, view, href) {
  const head = `<div class="section-head"><h2 id="ov-quality" class="section-title">채점 품질</h2><a class="button button--ghost button--small" href="${href}">자세히 보기</a></div>`;
  const own = all.filter((i) => view.klass === 'all' || String(Number(i.class)) === view.klass);
  const best = [...PAIRS].sort((x, y) => pairRows(own, y.a, y.b).length - pairRows(own, x.a, x.b).length)[0];
  const d = qualityData(all, { ...view, prop: 'all', pair: best.id });
  const { ag, ai, rd, pg, pair } = d;
  const bits = [
    headline(d),
    ag.n ? `${who(pair)}의 합계가 같은 증명은 ${percentText(ag.exact)}, 차이의 평균은 ${n1(ag.meanAbs)}점입니다.` : '두 채점자가 함께 채점한 증명이 아직 없습니다.',
    ai.n ? `AI 제안과 확정 점수가 같은 증명은 ${percentText(ai.after.exact)}입니다.` : '',
    rd.n ? `AI 판독이 그대로 맞은 증명은 ${percentText(rd.all.exact)}입니다.` : '',
  ].filter(Boolean).join(' ');
  return `<article class="panel an-card" aria-labelledby="ov-quality">${head}
    <p class="dash-card__answer">${escapeHtml(bits)}</p>
    ${explainFold(paperNote('quality', 'qualityOverviewNote'), '이 칸 풀어 읽기: 무엇을 보여 주나요?')}
    <p class="meta">채점을 끝낸 증명 ${pg.raters[0].n}개 / ${pg.items}개(채점자 1), 답을 확인한 활동지 ${pg.confirmed}개.</p>
  </article>`;
}

const csvValue = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : '') : v ?? '');
/** 결과표: 묶은 값만 */
export function qualityCsv(all, view) {
  const d = qualityData(all, view);
  const { ag, ai, rd, pg } = d;
  const head = ['구분', '이름', '증명 수', '값 1', '값 2', '값 3', '설명'];
  const rows = [
    ...pg.raters.map((r) => ['채점 진행', r.label, r.total, r.n, '', '', '값 1: 채점을 끝낸 증명 수']),
    ['채점자 일치도(합계)', d.pair.label, ag.n, ag.exact, ag.meanAbs, ag.icc, '값 1~3: 합계가 같은 비율, 차이의 평균(절댓값), ICC'],
    ['채점자 일치도(평균 차이)', d.pair.label, ag.n, ag.bias, ag.biasCi.lo, ag.biasCi.hi, '값 1~3: 평균 차이(앞 채점자 − 뒤 채점자), 95% 구간 아래·위'],
    ...ag.criteria.map((c) => ['채점자 일치도(기준)', c.title, c.n, c.exact, c.kappa, c.bias, '값 1~3: 점수가 같은 비율, 가중 카파, 평균 차이']),
    ['AI 제안(확정과)', '합계', ai.after.n, ai.after.exact, ai.after.near, ai.after.bias, '값 1~3: 같은 비율, 1점 이내 비율, 평균 차이(AI − 확정)'],
    ['AI 제안(보기 전 점수와)', '합계', ai.before.n, ai.before.exact, ai.before.near, ai.before.bias, '값 1~3: 같은 비율, 1점 이내 비율, 평균 차이(AI − 보기 전)'],
    ...[rd.all, ...rd.stages, ...rd.props].map((r) => ['AI 판독', r.label, r.n, ...r.counts, '값 1~3: 그대로 맞음, 글자만 다름, 수식·논리가 달라짐']),
  ];
  return toCsv([head, ...rows.map((r) => head.map((_, i) => csvValue(r[i])))]);
}
/** 다시 볼 증명: 연구 번호만 */
export function qualityRecheckCsv(all, view) {
  const d = qualityData(all, view);
  const head = ['연구 번호', '반', '차시', '명제', `${short(d.pair.a)} 합계`, `${short(d.pair.b)} 합계`, '차이', '2점 이상 다른 기준'];
  return toCsv([head, ...d.re.map((r) => [r.code, r.klass, r.stage, r.prop, r.ta, r.tb, r.diff, r.crit.join('; ')].map(csvValue))]);
}
