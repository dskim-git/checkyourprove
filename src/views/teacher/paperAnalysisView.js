// 관리자 > 수기 연구 > 연구 분석 (#/admin/paper/analysis/메뉴)
// 주제별 메뉴(2026-12-02 사용자 요청): 한눈에 보기, 사전·사후 설문, 증명 점수, 반영 비율과 자기 진단, 확신·증명법·체크, 서술 답, 채점 품질.
// 설문은 미리 계산한 통계(학생별 응답을 묶은 것), 점수는 선생님이 채점을 끝낸 것만 쓴다.
// 서술 답은 AI가 비슷한 뜻끼리 묶고 관리자가 고친다(services/paperOpen.js). 낱말 빈도는 워드클라우드로 본다.
// 고른 메뉴 밖의 조건(반, 점수 출처, 확인한 답만, 명제, 질문)은 메뉴를 옮겨도 이 탭에 남는다.

import { PAPER_METHODS, PAPER_OPEN, PAPER_SOURCES, PAPER_STAGES, paperProblem } from '../../data/paperStudy.js';
import { RUBRIC_TOTAL } from '../../data/rubric.js';
import { aiAgreement, answerSummary, checklistMatch, raterPairs, ratioImprove, readingSummary, scoreSummary, toCsv } from '../../services/paperAnalysis.js';
import { addGroup, groupOf, groupOpenAnswers, moveAnswer, openQuestion, openSummary, removeGroup, renameGroup } from '../../services/paperOpen.js';
import { flushPaper, isConfirmed, isGraded, paperItems, paperSaveState, paperStats, scoresFrom } from '../../state/paperStore.js';
import { barList, bindChartTips, columns, dotPlot, intervalPlot, scatter, statTiles, wordCloud } from '../../ui/charts.js';
import { notice } from '../../ui/components.js';
import { escapeHtml } from '../../ui/dom.js';
import { statementHtml } from '../../ui/mathText.js';
import { downloadCsv, paperChrome, reviewHref, SAVE_TEXT, withPaper } from './paperParts.js';

const fmt = (v, d = 1) => (v == null ? '–' : Number(v).toFixed(d));
const signed = (v, d = 1) => (v == null ? '–' : `${v > 0 ? '+' : ''}${Number(v).toFixed(d)}`);
const percent = (v) => (v == null ? '–' : `${Math.round(v * 10)}%`);
const share = (n, d) => (d ? `${Math.round((n / d) * 100)}%` : '–');
const SERIES = [
  { key: 1, label: '1차시 나의 증명', short: '나', cls: 'mine' },
  { key: 2, label: '2차시 AI의 증명', short: 'AI', cls: 'ai' },
  { key: 3, label: '3차시 최종 증명', short: '최종', cls: 'final' },
];
const SURVEY_SERIES = [
  { key: 'pre', label: '사전', short: '사전', cls: 'mine' },
  { key: 'post', label: '사후', short: '사후', cls: 'final' },
];
const table = (head, rows, label) => `<div class="table-wrap" role="region" aria-label="${escapeHtml(label)}" tabindex="0"><table class="data-table data-table--compact">
  <thead><tr>${head.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(([first, ...rest]) => `<tr><th scope="row">${escapeHtml(first)}</th>${rest.map((c) => `<td class="num">${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

/** 명제를 하나 고르면 제목 뒤에 붙이고, 그 명제의 문장을 보여 준다 */
const propTitle = (prop) => (prop === 'all' ? '' : `, 명제 ${prop}`);
const propStatement = (prop) => (prop === 'all' ? '' : `<p class="proposition__statement paper-statement">${statementHtml(paperProblem(prop).statement)}</p>`);

/** 메뉴: lead는 메뉴 맨 위에 쓰는 "여기서 보는 것" */
const MENU = [
  { id: 'overview', label: '한눈에 보기', lead: '주제마다 핵심 수치만 모았습니다. 자세한 그래프와 표는 각 메뉴에서 봅니다.' },
  { id: 'survey', label: '사전·사후 설문', lead: 'AI 리터러시 설문(20문항, 5점 척도)의 사전·사후 평균과 변화, 95% 신뢰구간을 봅니다.' },
  { id: 'score', label: '증명 점수', lead: '1~3차시를 모두 채점한 학생·명제의 점수를 차시, 명제, 채점 기준별로 비교합니다.' },
  { id: 'reflect', label: '반영 비율과 자기 진단', lead: '3차시에 표시한 나의 답변 비율과 점수 향상, 학생이 체크한 보완할 점과 채점 결과를 비교합니다.' },
  { id: 'answers', label: '확신·증명법·체크', lead: '학생이 활동지에 표시한 확신 정도, 보완할 점 체크, 반영 비율 분포, 체크한 증명 방법을 봅니다.' },
  { id: 'open', label: '서술 답', lead: '학생이 글로 쓴 답을 비슷한 뜻끼리 묶어 몇 명이 그렇게 답했는지 보고, 많이 나온 낱말을 워드클라우드로 봅니다.' },
  { id: 'quality', label: '채점 품질', lead: '채점자끼리 점수가 얼마나 같은지, 증명 판독이 맞았는지, AI 채점 제안이 확정 점수와 얼마나 같은지 봅니다.' },
];
export const analysisHref = (tab) => `#/admin/paper/analysis${tab && tab !== 'overview' ? `/${tab}` : ''}`;

const menuNav = (tab) => `<nav class="an-menu" aria-label="연구 분석 메뉴"><ul>${MENU.map((m) => `<li><a href="${analysisHref(m.id)}"${m.id === tab ? ' class="is-on" aria-current="page"' : ''}>${escapeHtml(m.label)}</a></li>`).join('')}</ul></nav>`;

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
function scoreSection(items, source, prop = 'all') {
  const s = scoreSummary(items, source);
  const graded = items.filter((i) => scoresFrom(i.id, source)).length;
  const intro = `<h2 id="pa-score" class="section-title">증명 점수 (${RUBRIC_TOTAL}점 만점${propTitle(prop)})</h2>
    ${propStatement(prop)}
    <p class="meta">점수 출처는 ${escapeHtml(PAPER_SOURCES.find((x) => x.id === source).label)}입니다. 채점을 끝낸 점수만 씁니다(AI 제안 점수는 쓰지 않음). 지금까지 증명 ${items.length}개 중 ${graded}개를 채점했습니다. 차시를 비교할 때는 세 차시를 모두 채점한 것만 씁니다.</p>`;
  if (!s.triples) return `<section class="panel" aria-labelledby="pa-score">${intro}${notice('eye', '아직 비교할 점수가 없습니다', '한 학생의 같은 명제를 1~3차시 모두 채점하면 여기에 그래프가 나옵니다.')}</section>`;
  const bound = Math.max(2, Math.ceil(Math.max(...s.points.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)])) / 2) * 2);
  return `<section class="panel" aria-labelledby="pa-score">${intro}
    ${s.students < 20 ? notice('warn', `학생 ${s.students}명의 결과입니다`, '채점한 학생이 적어 전체 학생의 경향으로 볼 수 없습니다. 채점이 늘어나면 결과도 바뀝니다.') : ''}
    ${statTiles([
      { label: '세 차시를 모두 채점함', value: `${s.students}명`, sub: prop === 'all' ? `학생별 명제로 세면 ${s.triples}개` : `명제 ${prop}` },
      { label: '평균 점수', value: `${fmt(s.overall[1])} → ${fmt(s.overall[2])} → ${fmt(s.overall[3])}`, sub: '나 → AI → 최종' },
      { label: '평균 향상 (최종 − 나)', value: signed(s.improve.mean), sub: '학생별로 평균을 낸 뒤 평균' },
      { label: '평균 격차 (AI − 나)', value: signed(s.gap.mean), sub: '학생별로 평균을 낸 뒤 평균' },
    ])}
    <div class="an-charts">
      ${prop === 'all' ? dotPlot({ title: '명제별 평균 점수', rows: s.byProp.map((p) => ({ label: `명제 ${p.prop} (${p.n}명)`, values: p.values })), max: RUBRIC_TOTAL, series: SERIES }) : ''}
      ${dotPlot({ title: `채점 기준별 달성률${propTitle(prop)}`, note: '기준마다 만점이 달라서 만점을 100%로 바꿔 비교했습니다.', rows: s.byCriterion.map((c) => ({ label: c.title, values: c.values })), max: 100, unit: '%', ticks: [0, 25, 50, 75, 100], series: SERIES })}
    </div>
    ${scatter({ title: `격차와 향상${propTitle(prop)}`, note: '점 하나가 학생 한 명의 명제 하나입니다. 오른쪽으로 갈수록 AI의 증명이 나의 증명보다 점수가 높았고, 위로 갈수록 최종 증명에서 점수가 많이 올랐습니다.', points: s.points.map((p) => ({ x: p.x, y: p.y, label: `${p.code} 명제 ${p.prop}` })), x: [-bound, bound], y: [-bound, bound], xLabel: '격차 (AI − 나)', yLabel: '향상 (최종 − 나)' })}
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

/** 반영 비율과 향상 */
function ratioSection(items, source, ok, onlyConfirmed, prop = 'all') {
  const r = ratioImprove(items, source, ok);
  const intro = `<h2 id="pa-ratio" class="section-title">반영 비율과 향상${propTitle(prop)}</h2>
    ${propStatement(prop)}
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
    <p class="meta">${prop === 'all' ? '표의 평균은 답(학생별 명제)마다 똑같이 세었고, 한 학생의 명제가 서로 다른 구간에 들어갈 수 있습니다. ' : ''}1차시 점수가 높은 학생은 오를 수 있는 점수가 적으므로 1차시 평균도 함께 보세요. 반영 비율은 학생이 스스로 표시한 값이고, 상관이 있어도 원인이라고 할 수 없습니다.</p>
  </section>`;
}

/** 학생이 체크한 보완할 점과 채점 결과 */
function checkSection(items, source, ok, onlyConfirmed, prop = 'all') {
  const c = checklistMatch(items, source, ok);
  const intro = `<h2 id="pa-check" class="section-title">학생이 찾은 보완할 점과 채점 결과${propTitle(prop)}</h2>
    <p class="meta">3차시에 학생이 "내 증명에서 보완할 점"으로 체크한 것과, 1차시 증명이 짝이 되는 채점 기준에서 감점되었는지 비교합니다. 아무것도 체크하지 않은 답과 1차시 증명이 비어 있는 것은 뺐습니다.${onlyConfirmed ? '' : ' 확인하지 않은 체크도 들어 있습니다.'}</p>`;
  if (!c.n) return `<section class="panel" aria-labelledby="pa-check">${intro}<p class="empty-text">아직 비교할 수 있는 자료가 없습니다.</p></section>`;
  return `<section class="panel" aria-labelledby="pa-check">${intro}
    ${c.students < 20 ? notice('warn', `학생 ${c.students}명의 결과입니다`, '학생이 적어 전체 학생의 경향으로 볼 수 없습니다.') : ''}
    ${statTiles([
      { label: '비교한 답', value: `${c.n}개`, sub: `학생 ${c.students}명` },
      { label: '"보완할 점을 찾지 못했다"에 체크함', value: `${c.none.n}개`, sub: c.none.n ? `이 가운데 ${c.none.lacked}개는 아래 다섯 기준 중 하나 이상에서 감점됨` : '' },
    ])}
    ${table(['보완할 점 (채점 기준)', '체크함, 감점됨', '체크 안 함, 감점됨', '체크함, 만점', '체크 안 함, 만점'], c.rows.map((r) => [`${r.label} (${r.criterion})`, `${r.both}개`, `${r.missed}개`, `${r.extra}개`, `${r.neither}개`]), '체크한 보완할 점과 채점 결과')}
    <p class="meta">"체크 안 함, 감점됨"은 채점에서는 부족했지만 학생이 체크하지 않은 것입니다. 체크리스트 문구와 채점 기준이 완전히 같지는 않아서, 서로 다르다고 해서 학생의 판단이 틀렸다고 할 수는 없습니다.${prop === 'all' ? ' 한 학생의 명제 3개를 각각 세었습니다.' : ''}</p>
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

// ── 서술 답 ──
const propText = (byProp) => [1, 2, 3].map((p) => `명제 ${p} ${byProp[p]}`).join(', ');
const answerLine = (a, coding, groups, edit) => `<li${a.none ? ' class="is-none"' : ''}>
    <span class="open-answer__who"><a href="${reviewHref(a.id)}">${escapeHtml(a.code)}</a><span class="meta">명제 ${a.prop}</span>${isConfirmed(a.id) ? '' : '<span class="tag">확인 전</span>'}</span>
    <span class="open-answer__text">${escapeHtml(a.text)}</span>
    ${edit ? `<label class="visually-hidden" for="mv-${escapeHtml(a.id)}">${escapeHtml(a.code)} 명제 ${a.prop} 답의 묶음</label>
      <select class="field__select open-answer__move" id="mv-${escapeHtml(a.id)}" data-move="${escapeHtml(a.id)}">
        <option value="">묶지 않음</option>${groups.map((g) => `<option value="${escapeHtml(g.id)}"${groupOf(coding, a) === g.id ? ' selected' : ''}>${escapeHtml(g.label)}</option>`).join('')}
      </select>` : ''}
  </li>`;

function openSection(items, view, run) {
  const s = openSummary(items, view.openQ, view.openProp);
  const whole = openSummary(paperItems(), view.openQ); // 지울 수 있는 빈 묶음은 조건과 상관없이 판단한다
  const { coding, groups } = s;
  const written = s.answers.length;
  const coded = written - s.loose.length;
  const ranked = [...groups].sort((a, b) => b.count - a.count);
  const pending = run.step != null;
  const ai = coding?.ai;
  const picker = `<div class="paper-filter">
      <div class="field"><label class="field__label" for="pa-q">질문</label><select class="field__select" id="pa-q" name="openQ">${PAPER_OPEN.map((o) => `<option value="${o.id}"${o.id === s.q.id ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select></div>
      <div class="field"><label class="field__label" for="pa-oprop">명제</label><select class="field__select" id="pa-oprop" name="openProp">${[['all', '명제 1~3 모두'], [1, '명제 1'], [2, '명제 2'], [3, '명제 3']].map(([v, t]) => `<option value="${v}"${v === view.openProp ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
    </div>`;
  const tools = `<div class="actions actions--start open-tools">
      ${coding?.groups?.length ? `
        ${s.loose.length ? `<button type="button" class="button button--secondary button--small" data-action="open-rest"${pending ? ' disabled' : ''}>묶지 않은 답 ${s.loose.length}개 AI로 나누기</button>` : ''}
        <button type="button" class="button button--ghost button--small" data-action="open-edit" aria-pressed="${view.openEdit}">${view.openEdit ? '고치기 끝내기' : '묶음 고치기'}</button>
        <button type="button" class="button button--ghost button--small" data-action="open-again"${pending ? ' disabled' : ''}>처음부터 다시 묶기</button>
        <button type="button" class="button button--ghost button--small" data-action="open-csv">CSV 내려받기</button>`
        : `<button type="button" class="button button--primary button--small" data-action="open-new"${pending || !written ? ' disabled' : ''}>AI로 비슷한 답 묶기</button>`}
      <span class="meta" role="status" data-open-step>${pending ? escapeHtml(run.step) : escapeHtml(SAVE_TEXT[paperSaveState()])}</span>
    </div>
    ${run.error ? `<p class="field__error" role="alert">${escapeHtml(run.error)}</p>` : ''}`;
  const intro = `${picker}
    <p class="meta">${s.asked}개 중 ${written}개에 답이 있습니다${s.none ? `("없음"·"모름" ${s.none}개 포함)` : ''}. 묶음은 두 반과 명제 1~3의 답을 함께 정했고, 위 조건은 셀 때만 씁니다. 연구 번호를 누르면 손글씨 원본을 봅니다.</p>`;
  const cloud = `<figure class="chart">
      <figcaption class="chart__head"><span class="chart__title">많이 나온 낱말</span></figcaption>
      <p class="meta">조사를 떼고 흔한 말을 빼고 센 낱말입니다. "없음"·"모름" 답은 뺐습니다. 낱말에 마우스를 올리면 횟수가 보입니다.</p>
      ${wordCloud({ words: s.words.slice(0, 35), empty: '셀 낱말이 없습니다.' })}
      ${s.words.length ? `<details class="chart-table"><summary>표로 보기</summary>${table(['낱말', '나온 횟수', '나온 답 수'], s.words.slice(0, 20).map((w) => [w.word, `${w.count}번`, `${w.docs}개`]), '낱말 빈도')}</details>` : ''}
    </figure>`;
  if (!coding?.groups?.length) {
    return `<section class="panel" aria-labelledby="pa-open">
      <h2 id="pa-open" class="section-title">${escapeHtml(s.q.label)}</h2>
      ${intro}
      ${notice('eye', '아직 비슷한 답끼리 묶지 않았습니다', '누르면 AI(관리자 설정의 교사 보조용 모델)가 이 질문의 답을 읽고 묶음(3~8개)을 정한 뒤 답마다 묶음을 고릅니다. 답 글과 명제 번호만 보내고 연구 번호와 반, 손글씨 그림은 보내지 않습니다. 묶은 뒤 묶음 이름과 각 답의 묶음을 직접 고칠 수 있습니다.')}
      ${tools}
      <div class="an-charts">${cloud}</div>
    </section>`;
  }
  const rows = groups.map((g) => ({ label: g.label, value: g.count, sub: `${share(g.count, written)}${view.openProp === 'all' ? ` · ${propText(g.byProp)}` : ''}` }));
  const groupBlock = (g) => {
    const body = `${g.desc && !view.openEdit ? `<p class="meta">${escapeHtml(g.desc)}</p>` : ''}
      ${g.list.length ? `<ul class="open-answers">${g.list.map((a) => answerLine(a, coding, groups, view.openEdit)).join('')}</ul>` : '<p class="empty-text">이 조건에 맞는 답이 없습니다.</p>'}`;
    if (!view.openEdit) {
      return `<details class="ref-card open-group"><summary><span>${escapeHtml(g.label)}</span><span class="num">${g.count}개 (${share(g.count, written)})</span></summary>${body}</details>`;
    }
    const empty = !whole.groups.find((x) => x.id === g.id)?.count;
    return `<section class="open-group is-edit" aria-label="${escapeHtml(g.label)}">
      <div class="open-group__head">
        <div class="field"><label class="field__label" for="gl-${g.id}">묶음 이름</label><input class="field__input" id="gl-${g.id}" name="glabel-${g.id}" data-group-label="${g.id}" maxlength="40" value="${escapeHtml(g.label)}"></div>
        <div class="field"><label class="field__label" for="gd-${g.id}">설명</label><input class="field__input" id="gd-${g.id}" name="gdesc-${g.id}" data-group-desc="${g.id}" maxlength="160" value="${escapeHtml(g.desc ?? '')}"></div>
        <span class="num">${g.count}개</span>
        ${empty ? `<button type="button" class="button button--ghost button--small" data-action="group-remove" data-group="${g.id}">빈 묶음 지우기</button>` : ''}
      </div>
      ${body}
    </section>`;
  };
  return `<section class="panel" aria-labelledby="pa-open">
    <h2 id="pa-open" class="section-title">${escapeHtml(s.q.label)}</h2>
    ${intro}
    ${statTiles([
      { label: '답이 있는 활동지', value: `${written}개`, sub: `${s.asked}개 중` },
      { label: '묶음', value: `${groups.length}개`, sub: ai?.fallback ? '낱말 규칙으로 묶음' : ai?.model ? `AI ${ai.model}` : '' },
      { label: '가장 많은 묶음', value: ranked[0]?.count ? ranked[0].label : '–', sub: ranked[0]?.count ? `${ranked[0].count}개 (${share(ranked[0].count, written)})` : '' },
      { label: '아직 묶지 않은 답', value: `${s.loose.length}개`, sub: s.changed ? `묶은 뒤 글을 고친 답 ${s.changed}개 포함` : '' },
    ])}
    ${ai?.fallback ? notice('warn', 'AI를 쓰지 못해 낱말 규칙으로 묶었습니다', '같은 낱말이 들어 있는지로만 묶어 뜻을 정확히 가르지 못합니다. AI 설정을 확인하고 "처음부터 다시 묶기"를 누르거나 묶음을 직접 고쳐 주세요.') : ''}
    ${tools}
    <div class="an-charts">
      ${barList({ title: `묶음별 답 수 (답 ${written}개 중 ${coded}개를 묶음)`, rows, unit: '개', wide: true })}
      ${cloud}
    </div>
    ${view.openProp === 'all' ? table(['묶음', '명제 1', '명제 2', '명제 3', '모두', '비율'], groups.map((g) => [g.label, String(g.byProp[1]), String(g.byProp[2]), String(g.byProp[3]), String(g.count), share(g.count, written)]), '묶음별 명제별 답 수') : ''}
    <p class="meta">비율은 답이 있는 활동지 ${written}개에 대한 비율입니다. 한 학생이 명제 3개에 답했으므로 같은 학생이 여러 번 셀 수 있습니다. 묶음은 연구자가 확인해야 하는 초안이며, 묶음 이름을 보고서에 쓰기 전에 답을 읽고 고쳐 주세요.</p>
    <h3 class="grade-sub__title">묶음별 답</h3>
    ${view.openEdit ? '<p class="meta">답 옆에서 묶음을 고르면 바로 저장합니다. 묶음 이름과 설명은 칸을 벗어나면 저장합니다.</p>' : ''}
    <div class="open-groups">${groups.map(groupBlock).join('')}
      ${s.loose.length ? `<section class="open-group is-loose" aria-label="아직 묶지 않은 답"><h4 class="open-group__title">아직 묶지 않은 답 (${s.loose.length})</h4>
        <ul class="open-answers">${s.loose.map((a) => answerLine(a, coding, groups, view.openEdit)).join('')}</ul></section>` : ''}
      ${view.openEdit ? `<form class="open-add" data-group-add><label class="field__label" for="g-new">새 묶음</label><input class="field__input" id="g-new" name="gnew" maxlength="40" placeholder="묶음 이름"><button type="submit" class="button button--secondary button--small">묶음 더하기</button></form>` : ''}
    </div>
  </section>`;
}

// ── 한눈에 보기 ──
function overview(items, answers, view, usable) {
  const card = (tab, tiles, line) => `<article class="panel an-card" aria-labelledby="ov-${tab}">
      <div class="section-head"><h2 id="ov-${tab}" class="section-title">${escapeHtml(MENU.find((m) => m.id === tab).label)}</h2><a class="button button--ghost button--small" href="${analysisHref(tab)}">자세히 보기</a></div>
      ${statTiles(tiles)}
      ${line ? `<p class="meta">${line}</p>` : ''}
    </article>`;
  const survey = paperStats('survey');
  const set = survey?.sets?.find((x) => x.id === 'all') ?? survey?.sets?.[0];
  const all = set?.factors?.[0];
  const top = set ? [...set.factors.slice(1)].sort((a, b) => b.diff - a.diff)[0] : null;
  const s = scoreSummary(items, view.source);
  const r = ratioImprove(items, view.source, usable);
  const c = checklistMatch(items, view.source, usable);
  const a = answerSummary(answers);
  const conf = (n) => {
    const cells = a.confidence.map((x) => x.cells[n]).filter((x) => x.n);
    const total = cells.reduce((t, x) => t + x.n, 0);
    return total ? cells.reduce((t, x) => t + x.mean * x.n, 0) / total : null;
  };
  const topCheck = [...a.checks.rows].filter((x) => x.id !== 'none').sort((x, y) => y.count - x.count)[0];
  const graded = items.filter((i) => isGraded(i.id)).length;
  const confirmed = items.filter((i) => isConfirmed(i.id)).length;
  const pair = raterPairs(items).pairs[0];
  const opens = PAPER_OPEN.map((q) => openSummary(answers, q.id));
  return `<div class="an-overview">
    ${card('survey', set ? [
      { label: '사전과 사후를 모두 낸 학생', value: `${set.n}명` },
      { label: '전체 평균 (5점 만점)', value: `${fmt(all.pre, 2)} → ${fmt(all.post, 2)}`, sub: `변화 ${signed(all.diff, 2)}, 95% 신뢰구간 ${signed(all.lo, 2)} ~ ${signed(all.hi, 2)}` },
    ] : [{ label: '설문 통계', value: '없음' }], top ? `가장 많이 오른 하위요인은 ${escapeHtml(top.name)}(${signed(top.diff, 2)})입니다. 전체 학생 기준입니다.` : '')}
    ${card('score', s.triples ? [
      { label: '세 차시를 모두 채점함', value: `${s.students}명`, sub: `학생별 명제 ${s.triples}개` },
      { label: `평균 점수 (${RUBRIC_TOTAL}점 만점)`, value: `${fmt(s.overall[1])} → ${fmt(s.overall[2])} → ${fmt(s.overall[3])}`, sub: '나 → AI → 최종' },
      { label: '평균 향상 (최종 − 나)', value: signed(s.improve.mean), sub: '학생별로 평균을 낸 뒤 평균' },
    ] : [{ label: '세 차시를 모두 채점함', value: '0명' }], s.triples ? (s.students < 20 ? `학생 ${s.students}명의 결과라 채점이 늘면 바뀝니다.` : '') : '한 학생의 같은 명제를 1~3차시 모두 채점하면 나옵니다.')}
    ${card('reflect', [
      { label: '나의 답변 비율 평균', value: percent(a.ratio.average.mean), sub: `학생 ${a.ratio.average.n}명` },
      { label: '반영 비율과 향상의 순위 상관', value: r.students < 10 ? '–' : fmt(r.rho, 2), sub: r.students < 10 ? `비교한 학생 ${r.students}명 (10명부터 계산)` : `학생 ${r.students}명` },
      { label: '보완할 점과 채점을 비교한 답', value: `${c.n}개` },
    ], '')}
    ${card('answers', [
      { label: '확신 평균 (별 5개)', value: `${fmt(conf(1), 2)} → ${fmt(conf(3), 2)}`, sub: '1차시 → 3차시, 명제 1~3 모두' },
      { label: '가장 많이 체크한 보완할 점', value: topCheck?.count ? topCheck.label : '–', sub: topCheck?.count ? `3차시 답 ${a.checks.n}개 중 ${topCheck.count}개` : '' },
    ], '')}
    <article class="panel an-card" aria-labelledby="ov-open">
      <div class="section-head"><h2 id="ov-open" class="section-title">서술 답</h2><a class="button button--ghost button--small" href="${analysisHref('open')}">자세히 보기</a></div>
      <ul class="an-open-list">${opens.map((o) => {
        const best = [...o.groups].sort((x, y) => y.count - x.count)[0];
        return `<li><span>${escapeHtml(o.q.label)}</span><span class="meta">답 ${o.answers.length}개${best?.count ? `, 가장 많은 묶음 "${escapeHtml(best.label)}" ${best.count}개 (${share(best.count, o.answers.length)})` : o.coding ? '' : ', 아직 묶지 않음'}</span></li>`;
      }).join('')}</ul>
    </article>
    ${card('quality', [
      { label: '채점을 끝낸 증명', value: `${graded}개`, sub: `${items.length}개 중 (채점자 1)` },
      { label: '답을 확인한 활동지', value: `${confirmed}개`, sub: `${items.length}개 중` },
      { label: '두 채점자가 함께 채점', value: pair ? `${pair.n}개` : '0개', sub: pair ? `합계가 같은 비율 ${Math.round(pair.exactTotal * 100)}%` : '' },
    ], '')}
  </div>`;
}

const filterBar = (view, items, withProp = false) => {
  const confirmed = items.filter((i) => isConfirmed(i.id)).length;
  return `<section class="an-filter" aria-label="활동지 분석 조건">
    <div class="paper-filter"><div class="field"><label class="field__label" for="pa-class">반</label>
      <select class="field__select" id="pa-class" name="klass">${[['all', '전체'], ['9', '9반'], ['10', '10반']].map(([v, t]) => `<option value="${v}"${v === view.klass ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="field"><label class="field__label" for="pa-source">점수 출처</label>
      <select class="field__select" id="pa-source" name="source">${PAPER_SOURCES.map((x) => `<option value="${x.id}"${x.id === view.source ? ' selected' : ''}>${escapeHtml(x.label)}</option>`).join('')}</select></div>
      ${withProp ? `<div class="field"><label class="field__label" for="pa-sprop">명제</label>
      <select class="field__select" id="pa-sprop" name="prop">${[['all', '명제 1~3 모두'], [1, '명제 1'], [2, '명제 2'], [3, '명제 3']].map(([v, t]) => `<option value="${v}"${v === view.prop ? ' selected' : ''}>${t}</option>`).join('')}</select></div>` : ''}
      <label class="check"><input type="checkbox" name="confirmed"${view.confirmed ? ' checked' : ''}><span>확인한 답만 쓰기 <span class="meta">답 ${items.length}개 중 ${confirmed}개를 확인했습니다. 점수에는 적용되지 않습니다(채점을 끝낸 것만 씀).</span></span></label></div>
  </section>`;
};

// 메뉴를 옮겨도 고른 조건을 지킨다(이 탭에서만)
const view = { klass: 'all', confirmed: false, source: 'r1', surveySet: 'all', methodProp: 1, openQ: PAPER_OPEN[0].id, openProp: 'all', openEdit: false, prop: 'all' };
const run = { step: null, error: '' };

export function renderPaperAnalysis(root, [tabId] = []) {
  const tab = MENU.some((m) => m.id === tabId) ? tabId : 'overview';
  return withPaper(root, '수기 연구', () => {
    let alive = true;
    const draw = (focusName = null) => {
      const all = paperItems();
      const items = all.filter((i) => view.klass === 'all' || String(Number(i.class)) === view.klass);
      const answers = view.confirmed ? items.filter((i) => isConfirmed(i.id)) : items;
      const usable = (id) => !view.confirmed || isConfirmed(id);
      // 증명 점수, 반영 비율과 자기 진단: 명제 하나만 볼 수 있다(2026-12-02 사용자 요청)
      const onProp = view.prop === 'all' ? items : items.filter((i) => i.prop === view.prop);
      const open = [...root.querySelectorAll('details[open]')].map((d) => d.querySelector('summary')?.textContent);
      const menu = MENU.find((m) => m.id === tab);
      const body = {
        overview: () => overview(items, answers, view, usable),
        survey: () => surveySection(paperStats('survey'), view.surveySet),
        score: () => scoreSection(onProp, view.source, view.prop),
        reflect: () => `${ratioSection(onProp, view.source, usable, view.confirmed, view.prop)}${checkSection(onProp, view.source, usable, view.confirmed, view.prop)}`,
        answers: () => answersSection(answers, view.confirmed, view.methodProp),
        open: () => openSection(answers, view, run),
        quality: () => `${raterSection(items)}${qualitySection(items)}`,
      }[tab]();
      root.innerHTML = `<div class="page page--teacher page--analysis page--paper">
        ${paperChrome('analysis', '종이 활동지와 사전·사후 설문의 결과를 주제별로 봅니다. 관리자만 볼 수 있습니다.')}
        ${menuNav(tab)}
        <p class="an-lead">${escapeHtml(menu.lead)}</p>
        ${tab === 'survey' ? '' : filterBar(view, items, tab === 'score' || tab === 'reflect')}
        ${body}
      </div>`;
      root.querySelectorAll('details').forEach((d) => { if (open.includes(d.querySelector('summary')?.textContent)) d.open = true; });
      if (focusName) root.querySelector(`[name="${focusName}"], [data-action="${focusName}"]`)?.focus({ preventScroll: true });
    };
    // 다시 그려도 스크롤 위치와 초점을 지킨다(묶음 이름 칸을 벗어나 다음 칸으로 간 경우 등)
    const keep = (focusName) => {
      const y = window.scrollY;
      const focused = document.activeElement?.id;
      draw(focusName);
      if (!focusName && focused) root.querySelector(`#${CSS.escape(focused)}`)?.focus({ preventScroll: true });
      window.scrollTo(0, y);
    };
    const coding = () => openSummary(paperItems(), view.openQ).coding;
    const runAi = async (fresh) => {
      if (run.step != null) return;
      if (fresh && coding()?.groups?.length && !window.confirm('묶음을 처음부터 다시 정할까요? 지금의 묶음 이름과, 직접 옮긴 답의 묶음이 모두 새로 바뀝니다.')) return;
      run.error = '';
      run.step = '시작하는 중…';
      keep();
      try {
        const r = await groupOpenAnswers(paperItems(), view.openQ, {
          fresh,
          onStep: (t) => {
            run.step = t;
            const slot = root.querySelector('[data-open-step]');
            if (slot && alive) slot.textContent = t;
          },
        });
        if (!r.assigned && !r.groups.length) run.error = '묶을 답이 없습니다.';
      } catch (error) {
        run.error = error?.message || 'AI가 답하지 못했어요. 잠시 뒤 다시 눌러 주세요.';
      }
      run.step = null;
      if (alive) keep();
    };
    const onChange = ({ target: t }) => {
      if (t.dataset.move) {
        const a = openSummary(paperItems(), view.openQ).answers.find((x) => x.id === t.dataset.move);
        if (a) moveAnswer(view.openQ, a, t.value || null);
        keep();
        return;
      }
      if (t.dataset.groupLabel || t.dataset.groupDesc) {
        const label = t.dataset.groupLabel ? t.value.trim() : null;
        if (t.dataset.groupLabel && !label) { keep(t.name); return; }
        renameGroup(view.openQ, t.dataset.groupLabel ?? t.dataset.groupDesc, label != null ? { label: label.slice(0, 40) } : { desc: t.value.trim().slice(0, 160) });
        keep();
        return;
      }
      if (!(t.name in view)) return;
      view[t.name] = t.type === 'checkbox' ? t.checked : t.name === 'methodProp' || ((t.name === 'openProp' || t.name === 'prop') && t.value !== 'all') ? Number(t.value) : t.value;
      if (t.name === 'openQ') run.error = '';
      keep(t.name);
    };
    const onClick = (event) => {
      const b = event.target.closest('[data-action]');
      if (!b) return;
      const action = b.dataset.action;
      if (action === 'open-new') runAi(true);
      else if (action === 'open-again') runAi(true);
      else if (action === 'open-rest') runAi(false);
      else if (action === 'open-edit') {
        view.openEdit = !view.openEdit;
        flushPaper();
        keep(action);
      } else if (action === 'group-remove') {
        removeGroup(view.openQ, b.dataset.group);
        keep();
      } else if (action === 'open-csv') {
        const q = openQuestion(view.openQ);
        const s = openSummary(paperItems(), q.id);
        const name = (a) => s.groups.find((g) => g.id === groupOf(s.coding, a));
        downloadCsv(toCsv([['연구 번호', '반', '명제', '답', '묶음', '묶음 설명'], ...s.answers.map((a) => [a.code, a.class, a.prop, a.text, name(a)?.label ?? '(묶지 않음)', name(a)?.desc ?? ''])]), `수기연구-서술답-${q.id}.csv`);
      }
    };
    const onSubmit = (event) => {
      if (!event.target.matches('[data-group-add]')) return;
      event.preventDefault();
      const label = event.target.elements.gnew.value.trim();
      if (!label) return;
      addGroup(view.openQ, label);
      keep('gnew');
    };
    draw();
    const stopTips = bindChartTips(root);
    root.addEventListener('change', onChange);
    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
    return () => {
      alive = false;
      flushPaper();
      stopTips();
      root.removeEventListener('change', onChange);
      root.removeEventListener('click', onClick);
      root.removeEventListener('submit', onSubmit);
    };
  });
}
