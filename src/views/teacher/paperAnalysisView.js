// 관리자 > 수기 연구 > 연구 분석 (#/admin/paper/analysis)
// 사전·사후 설문(미리 계산한 통계), 증명 점수(선생님이 채점을 끝낸 것만), 학생이 쓴 답(확신·증명법·체크·반영 비율·서술)을 그래프와 표로 본다.
// 설문은 학생별 응답을 올리지 않았으므로 미리 나눈 묶음(전체, 일부 학생 제외, 반별)만 고를 수 있다.

import { paperFields, PAPER_METHODS, PAPER_RATERS, PAPER_STAGES } from '../../data/paperStudy.js';
import { RUBRIC_TOTAL } from '../../data/rubric.js';
import { aiAgreement, answerSummary, checklistMatch, raterPairs, ratioImprove, readingSummary, scoreSummary } from '../../services/paperAnalysis.js';
import { isConfirmed, paperItems, paperStats, paperValue, scoresFrom } from '../../state/paperStore.js';
import { barList, bindChartTips, columns, dotPlot, intervalPlot, scatter, statTiles } from '../../ui/charts.js';
import { notice } from '../../ui/components.js';
import { escapeHtml } from '../../ui/dom.js';
import { paperChrome, reviewHref, withPaper } from './paperParts.js';

const fmt = (v, d = 1) => (v == null ? '–' : Number(v).toFixed(d));
const signed = (v, d = 1) => (v == null ? '–' : `${v > 0 ? '+' : ''}${Number(v).toFixed(d)}`);
const percent = (v) => (v == null ? '–' : `${Math.round(v * 10)}%`);
const SERIES = [
  { key: 1, label: '1차시 나의 증명', short: '나', cls: 'mine' },
  { key: 2, label: '2차시 AI의 증명', short: 'AI', cls: 'ai' },
  { key: 3, label: '3차시 최종 증명', short: '최종', cls: 'final' },
];
const SURVEY_SERIES = [
  { key: 'pre', label: '사전', short: '사전', cls: 'mine' },
  { key: 'post', label: '사후', short: '사후', cls: 'final' },
];
const SOURCES = [...PAPER_RATERS, { id: 'avg', label: '채점자 1과 2의 평균' }];
const OPEN = PAPER_STAGES.flatMap((s) => paperFields(s.n).filter((f) => f.open).map((f) => ({ id: `${s.n}-${f.key}`, stage: s.n, key: f.key, label: `${s.short} ${f.label}` })));
const table = (head, rows, label) => `<div class="table-wrap" role="region" aria-label="${escapeHtml(label)}" tabindex="0"><table class="data-table data-table--compact">
  <thead><tr>${head.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(([first, ...rest]) => `<tr><th scope="row">${escapeHtml(first)}</th>${rest.map((c) => `<td class="num">${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

/** 사전·사후 설문 */
function surveySection(survey, setId) {
  if (!survey?.sets?.length) return '<section class="panel"><h2 class="section-title">사전·사후 설문</h2><p class="empty-text">설문 통계가 아직 없습니다.</p></section>';
  const set = survey.sets.find((s) => s.id === setId) ?? survey.sets[0];
  const [all, ...factors] = set.factors;
  const head = ['', '학생 수', '사전 평균 (표준편차)', '사후 평균 (표준편차)', '변화', '95% 신뢰구간', '효과크기 dz', '오름/같음/내림', '신뢰도 α 사전 / 사후'];
  const row = (f) => [f.name, String(f.n), `${fmt(f.pre, 2)} (${fmt(f.preSd, 2)})`, `${fmt(f.post, 2)} (${fmt(f.postSd, 2)})`, signed(f.diff, 2), `${signed(f.lo, 2)} ~ ${signed(f.hi, 2)}`, fmt(f.dz, 2), `${f.up}/${f.same}/${f.down}`, f.aPre == null ? '–' : `${fmt(f.aPre, 2)} / ${fmt(f.aPost, 2)}`];
  // 점이 겹치지 않게 값이 있는 구간만 보여 준다(막대가 아니라 점이라 0부터 시작하지 않아도 된다)
  const from = (list) => Math.max(1, Math.min(3, Math.floor(Math.min(...list.flatMap((f) => [f.pre, f.post])))));
  const axis = (list) => ({ min: from(list), max: 5, ticks: [1, 2, 3, 4, 5].filter((t) => t >= from(list)), note: from(list) > 1 ? `차이가 잘 보이도록 가로축을 ${from(list)}점부터 그렸습니다.` : '' });
  const ends = set.factors.flatMap((f) => [f.lo, f.hi]);
  const lo = Math.min(-0.5, Math.floor(Math.min(...ends) * 2) / 2);
  const hi = Math.max(1, Math.ceil(Math.max(...ends) * 2) / 2);
  return `<section class="panel" aria-labelledby="pa-survey">
    <h2 id="pa-survey" class="section-title">사전·사후 설문 (AI 리터러시 20문항, 5점 척도)</h2>
    <div class="field field--inline"><label class="field__label" for="pa-set">분석할 학생</label>
      <select class="field__select" id="pa-set" name="surveySet">${survey.sets.map((s) => `<option value="${escapeHtml(s.id)}"${s.id === set.id ? ' selected' : ''}>${escapeHtml(s.label)} (${s.n}명)</option>`).join('')}</select></div>
    ${statTiles([
      { label: '사전과 사후를 모두 낸 학생', value: `${set.n}명` },
      { label: '전체 평균', value: `${fmt(all.pre, 2)} → ${fmt(all.post, 2)}`, sub: '5점 만점' },
      { label: '평균 변화', value: signed(all.diff, 2), sub: `95% 신뢰구간 ${signed(all.lo, 2)} ~ ${signed(all.hi, 2)}` },
      { label: '효과크기 dz', value: fmt(all.dz, 2), sub: `오름 ${all.up}, 같음 ${all.same}, 내림 ${all.down}명` },
    ])}
    <div class="an-charts">
      ${dotPlot({ title: '하위요인별 사전·사후 평균', rows: factors.map((f) => ({ label: f.name, values: { pre: f.pre, post: f.post } })), ...axis(factors), series: SURVEY_SERIES, digits: 2 })}
      ${intervalPlot({ title: '하위요인별 변화와 95% 신뢰구간', note: '점은 평균 변화(사후 − 사전), 선은 95% 신뢰구간입니다. 선이 0에 닿거나 0을 지나면 변화가 있다고 말하기 어렵습니다.', rows: set.factors.map((f) => ({ label: f.name, value: f.diff, lo: f.lo, hi: f.hi })), min: lo, max: hi })}
    </div>
    ${table(head, set.factors.map(row), '하위요인별 설문 결과')}
    <details class="disclosure"><summary>문항별 결과 (20문항)</summary>
      ${dotPlot({ title: '문항별 사전·사후 평균', rows: set.items.map((f) => ({ label: f.name, values: { pre: f.pre, post: f.post } })), ...axis(set.items), series: SURVEY_SERIES, digits: 2, wide: true })}
      ${table(head.slice(0, -1), set.items.map((f) => row(f).slice(0, -1)), '문항별 설문 결과')}
    </details>
    ${notice('eye', '결과를 읽을 때 주의할 점', '비교 집단이 없어 이 변화가 수업이나 AI 때문이라고 단정할 수 없습니다. 유의성 검정은 하지 않았고, 여러 요인과 문항을 함께 비교한 것도 보정하지 않았습니다. 학생이 스스로 평가한 답이며 증명 능력을 잰 것이 아닙니다.')}
    <p class="meta">사전이나 사후에 20문항을 모두 같은 답으로 고른 학생이 ${survey.flat}명 있습니다(전체 기준). 같은 답이 많으면 α가 높게 나올 수 있고, α가 높다고 네 요인으로 나뉜다는 뜻은 아닙니다. 사전 설문을 두 번 낸 학생은 나중 응답을 썼고, 이 학생을 뺀 결과도 따로 볼 수 있습니다. 신뢰구간은 학생을 10,000번 다시 뽑아 구했습니다(부트스트랩).</p>
  </section>`;
}

/** 증명 점수: 세 차시를 모두 채점한 것만 비교 */
function scoreSection(items, source) {
  const s = scoreSummary(items, source);
  const graded = items.filter((i) => scoresFrom(i.id, source)).length;
  const intro = `<h2 id="pa-score" class="section-title">증명 점수 (${RUBRIC_TOTAL}점 만점)</h2>
    <p class="meta">점수 출처는 ${escapeHtml(SOURCES.find((x) => x.id === source).label)}입니다. 채점을 끝낸 점수만 씁니다(AI 제안 점수는 쓰지 않음). 지금까지 증명 ${items.length}개 중 ${graded}개를 채점했습니다. 차시를 비교할 때는 세 차시를 모두 채점한 것만 씁니다.</p>`;
  if (!s.triples) return `<section class="panel" aria-labelledby="pa-score">${intro}${notice('eye', '아직 비교할 점수가 없습니다', '한 학생의 같은 명제를 1~3차시 모두 채점하면 여기에 그래프가 나옵니다.')}</section>`;
  const bound = Math.max(2, Math.ceil(Math.max(...s.points.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)])) / 2) * 2);
  return `<section class="panel" aria-labelledby="pa-score">${intro}
    ${s.students < 20 ? notice('warn', `학생 ${s.students}명의 결과입니다`, '채점한 학생이 적어 전체 학생의 경향으로 볼 수 없습니다. 채점이 늘어나면 결과도 바뀝니다.') : ''}
    ${statTiles([
      { label: '세 차시를 모두 채점함', value: `${s.students}명`, sub: `학생별 명제로 세면 ${s.triples}개` },
      { label: '평균 향상 (최종 − 나)', value: signed(s.improve.mean), sub: '학생별로 평균을 낸 뒤 평균' },
      { label: '평균 격차 (AI − 나)', value: signed(s.gap.mean), sub: '학생별로 평균을 낸 뒤 평균' },
    ])}
    <div class="an-charts">
      ${dotPlot({ title: '명제별 평균 점수', rows: s.byProp.map((p) => ({ label: `명제 ${p.prop} (${p.n}명)`, values: p.values })), max: RUBRIC_TOTAL, series: SERIES })}
      ${dotPlot({ title: '채점 기준별 달성률', note: '기준마다 만점이 달라서 만점을 100%로 바꿔 비교했습니다.', rows: s.byCriterion.map((c) => ({ label: c.title, values: c.values })), max: 100, unit: '%', ticks: [0, 25, 50, 75, 100], series: SERIES })}
    </div>
    ${scatter({ title: '격차와 향상', note: '점 하나가 학생 한 명의 명제 하나입니다. 오른쪽으로 갈수록 AI의 증명이 나의 증명보다 점수가 높았고, 위로 갈수록 최종 증명에서 점수가 많이 올랐습니다.', points: s.points.map((p) => ({ x: p.x, y: p.y, label: `${p.code} 명제 ${p.prop}` })), x: [-bound, bound], y: [-bound, bound], xLabel: '격차 (AI − 나)', yLabel: '향상 (최종 − 나)' })}
    <p class="meta">최종 증명은 AI의 증명을 보고 썼으므로, 점수가 오른 것을 모두 학생의 증명 능력이 나아진 것으로 볼 수는 없습니다.</p>
  </section>`;
}

function answersSection(items, onlyConfirmed, prop) {
  const a = answerSummary(items);
  const m = a.methods.find((x) => x.prop === prop);
  const cell = (c, count) => (c.n ? `${count}명 (${Math.round((count / c.n) * 100)}%)` : '–');
  return `<section class="panel" aria-labelledby="pa-answers">
    <h2 id="pa-answers" class="section-title">학생이 쓴 답</h2>
    ${onlyConfirmed ? '' : notice('warn', '확인하지 않은 AI 판독이 들어 있습니다', '별과 반영 비율처럼 애매한 표시는 확인하면 값이 바뀔 수 있습니다. 논문이나 보고서에는 위에서 "확인한 답만"을 고른 결과를 쓰세요.')}
    ${items.length ? `<div class="an-charts">
      ${dotPlot({ title: '명제별 확신 정도 (별 1~5개)', note: '표시하지 않은 답은 빼고 평균을 냈습니다. 차시마다 답한 학생이 조금씩 다릅니다.', rows: a.confidence.map((c) => ({ label: `명제 ${c.prop}`, values: c.values })), min: 1, max: 5, ticks: [1, 2, 3, 4, 5], unit: '개', series: SERIES, digits: 2, missing: '답 없음' })}
      ${barList({ title: `내 증명에서 보완할 점으로 체크한 것 (3차시 답 ${a.checks.n}개)`, rows: a.checks.rows.map((r) => ({ label: r.label, value: r.count, sub: a.checks.n ? `${Math.round((r.count / a.checks.n) * 100)}%` : '' })), unit: '개', wide: true })}
    </div>
    <p class="meta">확신 정도의 답 수: ${a.confidence.map((c) => `명제 ${c.prop}(${PAPER_STAGES.map((s) => `${s.short} ${c.cells[s.n].n}개`).join(', ')})`).join(', ')}. 보완할 점은 여러 개를 고를 수 있고, 아무것도 체크하지 않은 답은 ${a.checks.empty}개입니다.</p>
    <h3 class="grade-sub__title">반영 비율 (3차시)</h3>
    ${statTiles([
      { label: '나의 답변 비율 평균', value: percent(a.ratio.average.mean), sub: `학생 ${a.ratio.average.n}명, 학생별로 평균을 낸 뒤 평균` },
      ...a.ratio.byProp.map((p) => ({ label: `명제 ${p.prop}`, value: percent(p.mean), sub: `${p.n}명` })),
      { label: '비율을 알 수 없는 답', value: `${a.ratio.total - a.ratio.n}개`, sub: '계산에서 뺐습니다' },
    ])}
    <div class="an-charts">
      ${columns({ title: '나의 답변 비율 분포', note: `3차시 답 ${a.ratio.n}개입니다. 반 칸(5%)은 바로 아래 10% 칸에 넣었습니다(예: 75%는 70%).`, bins: a.ratio.bins.map((count, k) => ({ label: String(k * 10), full: `${k * 10}%`, count, tip: `나의 답변 ${k * 10}%: ${count}개` })), axisLabel: '나의 답변 비율 (%)' })}
      ${barList({ title: '반영 비율을 나타낸 방식', rows: a.ratio.styles.map((x) => ({ label: x.label, value: x.count })), unit: '개', wide: true })}
    </div>
    <div class="section-head"><h3 class="grade-sub__title">체크한 증명 방법</h3>
      <div class="field field--inline"><label class="visually-hidden" for="pa-prop">명제 고르기</label>
      <select class="field__select" id="pa-prop" name="methodProp">${[1, 2, 3].map((p) => `<option value="${p}"${p === prop ? ' selected' : ''}>명제 ${p}</option>`).join('')}</select></div></div>
    ${table(['', ...PAPER_STAGES.map((s) => `${s.label} (${m.stages[s.n].n}명)`)], [
      ...PAPER_METHODS.map((x) => [x.label, ...PAPER_STAGES.map((s) => cell(m.stages[s.n], m.stages[s.n].counts[x.id]))]),
      ['체크하지 않음', ...PAPER_STAGES.map((s) => cell(m.stages[s.n], m.stages[s.n].none))],
      ['여러 개 체크함', ...PAPER_STAGES.map((s) => cell(m.stages[s.n], m.stages[s.n].many))],
    ], `명제 ${prop}에서 체크한 증명 방법`)}
    <p class="meta">여러 개를 체크한 학생은 체크한 방법마다 한 번씩 세었으므로 비율을 더하면 100%가 넘을 수 있습니다.</p>` : '<p class="empty-text">조건에 맞는 답이 없습니다.</p>'}
  </section>`;
}

function openSection(items, openId, prop) {
  const q = OPEN.find((o) => o.id === openId) ?? OPEN[0];
  const answers = items.filter((i) => i.stage === q.stage && i.prop === prop).map((i) => ({ i, text: String(paperValue(i.id, q.key) ?? '').trim() }));
  const written = answers.filter((x) => x.text);
  return `<section class="panel" aria-labelledby="pa-open">
    <h2 id="pa-open" class="section-title">서술한 답 모아 보기</h2>
    <div class="paper-filter">
      <div class="field"><label class="field__label" for="pa-q">질문</label><select class="field__select" id="pa-q" name="openQ">${OPEN.map((o) => `<option value="${o.id}"${o === q ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select></div>
      <div class="field"><label class="field__label" for="pa-oprop">명제</label><select class="field__select" id="pa-oprop" name="openProp">${[1, 2, 3].map((p) => `<option value="${p}"${p === prop ? ' selected' : ''}>명제 ${p}</option>`).join('')}</select></div>
    </div>
    <p class="meta">${answers.length}명 중 ${written.length}명이 썼습니다. "없음"이라고 쓴 답도 들어 있습니다. 연구 번호를 누르면 손글씨 원본을 볼 수 있습니다.</p>
    ${written.length ? `<ul class="paper-open">${written.map(({ i, text }) => `<li><a href="${reviewHref(i.id)}">${escapeHtml(i.code)}</a><span>${escapeHtml(text)}</span>${isConfirmed(i.id) ? '' : '<span class="tag">확인 전</span>'}</li>`).join('')}</ul>` : '<p class="empty-text">쓴 답이 없습니다.</p>'}
  </section>`;
}

/** 반영 비율과 향상 */
function ratioSection(items, source, ok, onlyConfirmed) {
  const r = ratioImprove(items, source, ok);
  const intro = `<h2 id="pa-ratio" class="section-title">반영 비율과 향상</h2>
    <p class="meta">1차시와 3차시를 모두 채점했고 반영 비율을 알 수 있는 것만 씁니다. 향상은 3차시 점수에서 1차시 점수를 뺀 값입니다.${onlyConfirmed ? '' : ' 확인하지 않은 반영 비율도 들어 있습니다.'}</p>`;
  if (!r.points.length) return `<section class="panel" aria-labelledby="pa-ratio">${intro}<p class="empty-text">아직 비교할 수 있는 자료가 없습니다.</p></section>`;
  const bound = Math.max(2, Math.ceil(Math.max(...r.points.map((p) => Math.abs(p.improve))) / 2) * 2);
  return `<section class="panel" aria-labelledby="pa-ratio">${intro}
    ${r.students < 20 ? notice('warn', `학생 ${r.students}명의 결과입니다`, '학생이 적어 전체 학생의 경향으로 볼 수 없습니다.') : ''}
    ${statTiles([
      { label: '비교한 학생', value: `${r.students}명`, sub: `학생별 명제로 세면 ${r.points.length}개` },
      { label: '순위 상관 (스피어만 ρ)', value: r.students < 10 ? '–' : fmt(r.rho, 2), sub: r.students < 10 ? '학생이 10명 이상일 때 계산합니다' : '나의 반영 비율과 향상, 학생별 평균으로 계산' },
    ])}
    ${scatter({ title: '나의 반영 비율과 향상', note: '점 하나가 학생 한 명의 명제 하나입니다. 오른쪽으로 갈수록 나의 답변을 많이 반영했다고 표시했고, 위로 갈수록 점수가 많이 올랐습니다.', points: r.points.map((p) => ({ x: p.mine, y: p.improve, label: `${p.code} 명제 ${p.prop}` })), x: [0, 10], y: [-bound, bound], xLabel: '나의 답변 (칸, 한 칸 10%)', yLabel: '향상 (최종 − 나)' })}
    ${table(['나의 답변 비율', '답 수', '학생 수', '1차시 평균', '3차시 평균', '평균 향상'], r.groups.map((g) => [g.label, `${g.n}개`, `${g.students}명`, fmt(g.before), fmt(g.after), signed(g.improve)]), '반영 비율 구간별 점수')}
    <p class="meta">표의 평균은 답(학생별 명제)마다 똑같이 세었고, 한 학생의 명제가 서로 다른 구간에 들어갈 수 있습니다. 1차시 점수가 높은 학생은 오를 수 있는 점수가 적으므로 1차시 평균도 함께 보세요. 반영 비율은 학생이 스스로 표시한 값이고, 상관이 있어도 원인이라고 할 수 없습니다.</p>
  </section>`;
}

/** 학생이 체크한 보완할 점과 채점 결과 */
function checkSection(items, source, ok, onlyConfirmed) {
  const c = checklistMatch(items, source, ok);
  const intro = `<h2 id="pa-check" class="section-title">학생이 찾은 보완할 점과 채점 결과</h2>
    <p class="meta">3차시에 학생이 "내 증명에서 보완할 점"으로 체크한 것과, 1차시 증명이 짝이 되는 채점 기준에서 감점되었는지 비교합니다. 아무것도 체크하지 않은 답과 1차시 증명이 비어 있는 것은 뺐습니다.${onlyConfirmed ? '' : ' 확인하지 않은 체크도 들어 있습니다.'}</p>`;
  if (!c.n) return `<section class="panel" aria-labelledby="pa-check">${intro}<p class="empty-text">아직 비교할 수 있는 자료가 없습니다.</p></section>`;
  return `<section class="panel" aria-labelledby="pa-check">${intro}
    ${c.students < 20 ? notice('warn', `학생 ${c.students}명의 결과입니다`, '학생이 적어 전체 학생의 경향으로 볼 수 없습니다.') : ''}
    ${statTiles([
      { label: '비교한 답', value: `${c.n}개`, sub: `학생 ${c.students}명` },
      { label: '"보완할 점을 찾지 못했다"에 체크함', value: `${c.none.n}개`, sub: c.none.n ? `이 가운데 ${c.none.lacked}개는 아래 다섯 기준 중 하나 이상에서 감점됨` : '' },
    ])}
    ${table(['보완할 점 (채점 기준)', '체크함, 감점됨', '체크 안 함, 감점됨', '체크함, 만점', '체크 안 함, 만점'], c.rows.map((r) => [`${r.label} (${r.criterion})`, `${r.both}개`, `${r.missed}개`, `${r.extra}개`, `${r.neither}개`]), '체크한 보완할 점과 채점 결과')}
    <p class="meta">"체크 안 함, 감점됨"은 채점에서는 부족했지만 학생이 체크하지 않은 것입니다. 체크리스트 문구와 채점 기준이 완전히 같지는 않아서, 서로 다르다고 해서 학생의 판단이 틀렸다고 할 수는 없습니다. 한 학생의 명제 3개를 각각 세었습니다.</p>
  </section>`;
}

/** 채점자끼리 얼마나 같은지 */
function raterSection(items) {
  const r = raterPairs(items);
  return `<section class="panel" aria-labelledby="pa-raters">
    <h2 id="pa-raters" class="section-title">채점자 간 일치도</h2>
    <p class="meta">두 채점자가 모두 채점을 끝낸 증명만 비교합니다. 채점한 수는 ${r.counts.map((x) => `${escapeHtml(x.label)} ${x.n}개`).join(', ')}입니다.</p>
    ${r.pairs.length ? r.pairs.map((p) => `<h3 class="grade-sub__title">${escapeHtml(p.a.label)}와 ${escapeHtml(p.b.label)} (${p.n}개)</h3>
      ${table(['채점 기준', '점수가 같은 비율', '가중 카파'], p.criteria.map((c) => [c.title, c.exact == null ? '–' : `${Math.round(c.exact * 100)}%`, c.kappa == null ? '계산할 수 없음' : c.kappa.toFixed(2)]), `${p.a.label}와 ${p.b.label}의 일치도`)}
      <p class="meta">합계가 같은 비율은 ${Math.round(p.exactTotal * 100)}%이고, 합계 차이의 평균(절댓값)은 ${fmt(p.meanDiff)}점입니다.</p>`).join('') : '<p class="empty-text">두 채점자가 모두 채점한 증명이 아직 없습니다.</p>'}
    <p class="meta">같은 사람이 두 자리에서 채점했다면 채점자 간 일치도가 아니라 같은 사람의 채점이 얼마나 일관적인지를 뜻합니다(채점자 내 일치도). 채점자 1은 차시와 연구 번호를 보고 채점했으며 AI 채점을 봤을 수도 있습니다. 점수가 거의 모두 같으면 카파가 낮게 나오거나 계산되지 않을 수 있습니다.</p>
  </section>`;
}

function qualitySection(items) {
  const r = readingSummary(items);
  const ai = aiAgreement(items);
  const line = (x) => (x ? `${x.n}개 중 합계가 같은 것 ${x.same}개, 1점 이내 ${x.near}개, 평균 차이(AI − 선생님) ${signed(x.diff)}점` : '아직 없습니다');
  return `<section class="panel" aria-labelledby="pa-quality">
    <h2 id="pa-quality" class="section-title">판독과 AI 채점 살펴보기</h2>
    <div class="an-charts">
      ${barList({ title: `증명 판독 확인 결과 (채점한 ${r.n}개)`, rows: r.rows.map((x) => ({ label: x.label, value: x.count, sub: r.n ? `${Math.round((x.count / r.n) * 100)}%` : '' })), unit: '개', wide: true })}
      <dl class="paper-facts"><div><dt>AI 제안과 확정한 점수</dt><dd>${line(ai.after)}</dd></div>
        <div><dt>AI 제안과, 제안을 보기 전에 매긴 점수</dt><dd>${line(ai.before)}</dd></div></dl>
    </div>
    <p class="meta">AI 제안을 본 뒤 확정한 점수는 제안의 영향을 받았을 수 있습니다. AI가 얼마나 정확한지 보려면 제안을 보기 전에 매긴 점수와 비교하세요.</p>
  </section>`;
}

export function renderPaperAnalysis(root) {
  return withPaper(root, '수기 연구', () => {
    const view = { klass: 'all', confirmed: false, source: 'r1', surveySet: 'all', methodProp: 1, openQ: OPEN[0].id, openProp: 1 };
    const draw = (focusName = null) => {
      const items = paperItems().filter((i) => view.klass === 'all' || String(Number(i.class)) === view.klass);
      const answers = view.confirmed ? items.filter((i) => isConfirmed(i.id)) : items;
      const usable = (id) => !view.confirmed || isConfirmed(id);
      const confirmed = items.filter((i) => isConfirmed(i.id)).length;
      const open = [...root.querySelectorAll('details[open]')].map((d) => d.querySelector('summary')?.textContent);
      root.innerHTML = `<div class="page page--teacher page--analysis page--paper">
        ${paperChrome('analysis', '종이 활동지와 사전·사후 설문의 결과를 그래프와 표로 봅니다. 관리자만 볼 수 있습니다.')}
        ${surveySection(paperStats('survey'), view.surveySet)}
        <section class="panel" aria-labelledby="pa-filter">
          <h2 id="pa-filter" class="section-title">활동지 분석 조건</h2>
          <div class="paper-filter"><div class="field"><label class="field__label" for="pa-class">반</label>
            <select class="field__select" id="pa-class" name="klass">${[['all', '전체'], ['9', '9반'], ['10', '10반']].map(([v, t]) => `<option value="${v}"${v === view.klass ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
            <div class="field"><label class="field__label" for="pa-source">점수 출처</label>
            <select class="field__select" id="pa-source" name="source">${SOURCES.map((s) => `<option value="${s.id}"${s.id === view.source ? ' selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}</select></div>
            <label class="check"><input type="checkbox" name="confirmed"${view.confirmed ? ' checked' : ''}><span>확인한 답만 쓰기 <span class="meta">답 ${items.length}개 중 ${confirmed}개를 확인했습니다. 점수에는 적용되지 않습니다(채점을 끝낸 것만 씀).</span></span></label></div>
        </section>
        ${scoreSection(items, view.source)}
        ${ratioSection(items, view.source, usable, view.confirmed)}
        ${checkSection(items, view.source, usable, view.confirmed)}
        ${raterSection(items)}
        ${answersSection(answers, view.confirmed, view.methodProp)}
        ${openSection(answers, view.openQ, view.openProp)}
        ${qualitySection(items)}
      </div>`;
      root.querySelectorAll('details').forEach((d) => { if (open.includes(d.querySelector('summary')?.textContent)) d.open = true; });
      if (focusName) root.querySelector(`[name="${focusName}"]`)?.focus({ preventScroll: true });
    };
    const onChange = ({ target: t }) => {
      if (!(t.name in view)) return;
      view[t.name] = t.type === 'checkbox' ? t.checked : t.name.endsWith('Prop') ? Number(t.value) : t.value;
      const y = window.scrollY;
      draw(t.name);
      window.scrollTo(0, y);
    };
    draw();
    const stopTips = bindChartTips(root);
    root.addEventListener('change', onChange);
    return () => {
      stopTips();
      root.removeEventListener('change', onChange);
    };
  });
}
