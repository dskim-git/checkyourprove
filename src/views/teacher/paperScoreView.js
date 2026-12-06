// 연구 분석 > 증명 점수 (2026-12-04 개편)와 "한눈에 보기"의 점수 요약.
// 계산은 services/paperScoreStats.js. 점수는 채점을 끝낸 것만 쓰고, 화면과 CSV에는 연구 번호만 쓴다. 저장하거나 보내지 않는다.

import { PAPER_SOURCES, PAPER_STAGES, paperProblem } from '../../data/paperStudy.js';
import { ACTUAL_METHOD_OPTIONS, COMPLETENESS_OPTIONS, DEFAULT_RUBRIC, RUBRIC_TOTAL } from '../../data/rubric.js';
import { toCsv } from '../../services/paperAnalysis.js';
import { aiRelation, aiSeenShare, BANDS, calibration, CHANGE_BINS, coverage, criteria, distributions, forms, heat, MIN_TEST, robustness, scoreAnalysis, selfCheck, startBands, TRANSITIONS } from '../../services/paperScoreStats.js';
import { effectWord, LINK_MIN, pText } from '../../services/paperSurveyStats.js';
import { columns, scatter } from '../../ui/charts.js';
import { notice } from '../../ui/components.js';
import { choiceChips, dashCard, dashTable, explainFold, findings, foldTable, forest, glossary, heatTable, jumpBar, pairPlot, percentText, rateBars, signedNum, stackedBars, stageDots, STAGE_KEYS, verdictBadge } from '../../ui/dashboard.js';
import { escapeHtml } from '../../ui/dom.js';
import { statementHtml } from '../../ui/mathText.js';
import { paperNote } from './paperNotes.js';

const n1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–');
const n2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');
const s1 = (v) => (Number.isFinite(v) ? signedNum(v, 1) : '–');
const pc = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : '–');
const share = (k, n) => (n ? `${Math.round((k / n) * 100)}%` : '–');
const of = (k, n) => (n ? `${share(k, n)} (${k}/${n})` : '해당 없음');
const range = (c) => (c?.lo == null ? '–' : `${signedNum(c.lo, 1)} ~ ${signedNum(c.hi, 1)}`);
const higher = (v) => (v >= 0 ? '높았' : '낮았');
const stageName = (n) => STAGE_KEYS.find((s) => s.key === n).label;

/** 명제 조건을 걸었는지와 점수 출처를 설명하는 말 */
const sourceName = (source) => PAPER_SOURCES.find((x) => x.id === source).label;

// ── 위쪽: 조건 ──
function toolbar(view) {
  return `<div class="dash-toolbar dash-toolbar--start">
      ${choiceChips({ name: 'prop', legend: '명제', value: String(view.prop), options: [['all', '1~3 모두'], ['1', '명제 1'], ['2', '명제 2'], ['3', '명제 3']].map(([id, label]) => ({ id, label })) })}
      ${choiceChips({ name: 'klass', legend: '반', value: view.klass, options: [['all', '전체'], ['9', '9반'], ['10', '10반']].map(([id, label]) => ({ id, label })) })}
      ${choiceChips({ name: 'source', legend: '점수 출처', value: view.source, options: PAPER_SOURCES.map((x) => ({ id: x.id, label: x.label })) })}
    </div>
    <div class="dash-toolbar">
      <label class="check"><input type="checkbox" name="confirmed"${view.confirmed ? ' checked' : ''}><span>확인한 답만 쓰기 <span class="meta">확신·보완할 점 체크에만 적용됩니다. 점수는 늘 채점을 끝낸 것만 씁니다.</span></span></label>
      <div class="actions actions--start"><button type="button" class="button button--ghost button--small" data-action="score-csv">결과표 CSV</button><button type="button" class="button button--ghost button--small" data-action="score-students-csv">학생별 CSV</button><button type="button" class="button button--ghost button--small" data-jump="sc-terms">용어 설명 보기</button></div>
    </div>
    ${view.prop === 'all' ? '' : `<p class="proposition__statement paper-statement">${statementHtml(paperProblem(view.prop).statement)}</p>`}`;
}

function coverageBox(cov) {
  const percent = cov.items ? Math.round((cov.graded / cov.items) * 100) : 0;
  return `<section class="panel dash-coverage" aria-labelledby="sc-cov">
    <h2 id="sc-cov" class="dash-coverage__title">채점 진행: 증명 ${cov.items}개 중 ${cov.graded}개 (${percent}%)</h2>
    <div class="dash-coverage__bar" role="img" aria-label="증명 ${cov.items}개 중 ${cov.graded}개 채점"><span style="width:${percent}%"></span></div>
    <p class="meta">차시를 비교하는 분석은 같은 명제를 1~3차시 모두 채점한 것만 씁니다: 학생별 명제 ${cov.triples}개(학생 ${cov.students}명) / 가능한 ${cov.possible}개.${cov.missing2 ? ` 1·3차시만 채점한 ${cov.missing2}개는 2차시를 채점하면 들어옵니다.` : ''}</p>
    ${foldTable('차시·명제별 채점 수', dashTable(['차시', '명제 1', '명제 2', '명제 3'], cov.cells.map((c) => ({ head: stageName(c.stage), cells: c.props.map((p) => `${p.graded} / ${p.n}`) })), '차시와 명제별 채점 수'))}
  </section>`;
}

// ── 핵심 결과 ──
const bigStages = (v) => `<div class="stage-trio">${STAGE_KEYS.map((s, i) => `${i ? '<span class="stage-trio__arrow" aria-hidden="true">→</span>' : ''}<div class="stage-trio__item"><span class="stage-trio__label"><span class="chart-key chart-key--${s.cls}" aria-hidden="true"></span>${s.short === 'AI' ? 'AI 증명' : s.key === 1 ? '나의 증명' : '최종 증명'}</span><span class="stage-trio__value">${n1(v[s.key])}</span></div>`).join('')}</div>`;

const improveText = (c) => `3차시 최종 증명이 1차시 나의 증명보다 평균 ${Math.abs(c.diff).toFixed(1)}점 ${higher(c.diff)}습니다.`;
const improveWhy = (c) => {
  if (c.n < MIN_TEST) return `학생이 ${c.n}명이라 검정 결과로 판단하지 않습니다(${MIN_TEST}명부터).`;
  return {
    clear: `95% 신뢰구간(${range(c)})이 0을 지나지 않아, 우연만으로 보기는 어려운 차이입니다.`,
    weak: `95% 신뢰구간(${range(c)})이나 검정 가운데 하나가 기준에 못 미쳐 근거가 약합니다.`,
    unsure: `95% 신뢰구간(${range(c)})이 0에 걸쳐 있어 차이가 있다고 말하기 어렵습니다.`,
  }[c.v.id];
};
const FINAL_CAUTION = '최종 증명은 AI의 증명을 보고 쓴 것이므로, 오른 점수를 모두 학생의 증명 능력이 나아진 것으로 볼 수는 없습니다.';

function hero(a) {
  const c = a.comparisons[0];
  const chips = [
    ['비교한 학생', `${c.n}명`, `학생별 명제 ${a.rows.length}개`],
    ['평균 향상 (최종 − 나)', s1(c.diff), `95% 구간 ${range(c)}`],
    ['효과크기 dz', n2(c.dz), c.dz == null ? '계산할 수 없음' : `크기: ${effectWord(c.dz)}`],
    ['점수가 오른 학생', `${c.up}명`, `${share(c.up, c.n)} · 같음 ${c.same}, 내림 ${c.down}명`],
  ];
  return `<section class="panel dash-hero" aria-labelledby="sc-hero">
    <h2 id="sc-hero" class="dash-hero__title">${escapeHtml(improveText(c))}</h2>
    <div class="dash-hero__body"><div class="dash-hero__main"><span class="dash-hero__eyebrow">평균 점수 (${RUBRIC_TOTAL}점 만점) · 나 → AI → 최종</span>${bigStages(a.v)}
        <span class="dash-hero__badges"><span class="dz-delta dz-delta--big ${c.diff >= 0 ? 'is-up' : 'is-down'}">${s1(c.diff)}</span>${verdictBadge(c.v)}</span></div>
      <dl class="dash-hero__chips">${chips.map(([k, v, sub]) => `<div><dt>${escapeHtml(k)}</dt><dd><b>${escapeHtml(v)}</b><span>${escapeHtml(sub)}</span></dd></div>`).join('')}</dl>
    </div>
    <p class="dash-hero__why">${escapeHtml(improveWhy(c))} ${FINAL_CAUTION}</p>
  </section>`;
}

function highlights(a, crit, ai) {
  const best = [...crit].sort((x, y) => y.change.diff - x.change.diff)[0];
  const low = [...crit].sort((x, y) => x.rate[3] - y.rate[3])[0];
  const count = (id) => ai.patterns.find((p) => p.id === id).count;
  return findings([
    { kicker: '가장 많이 좋아진 채점 기준', value: `${signedNum(best.change.diff, 0)}%p`, text: `${best.title}: 1차시 ${pc(best.rate[1])} → 최종 ${pc(best.rate[3])}`, tone: best.change.v.id === 'clear' ? 'up' : 'info' },
    { kicker: '최종에서도 가장 낮은 기준', value: pc(low.rate[3]), text: `${low.title}의 달성률. 1차시 ${pc(low.rate[1])}, AI 증명 ${pc(low.rate[2])}`, tone: 'weak' },
    ai.closure == null
      ? { kicker: 'AI와의 격차를 메운 정도', value: '–', text: 'AI 증명이 나의 증명보다 높았던 것이 아직 없습니다.', tone: 'info' }
      : { kicker: 'AI와의 격차를 메운 정도', value: `${Math.round(ai.closure * 100)}%`, text: `AI 증명이 더 높았던 ${ai.ahead}개에서, 최종 증명이 그 점수 차이만큼 오른 비율`, tone: 'info' },
    { kicker: '최종이 처음보다 낮아진 증명', value: `${count('down')}개`, text: `${a.rows.length}개 중. 처음 점수 그대로(만점 아님)는 ${count('same')}개`, tone: count('down') ? 'weak' : 'up' },
  ]);
}

// ── 질문 카드 ──
function stagesCard(a, view) {
  const [improve, gap, beyond] = a.comparisons;
  const answer = `${improveText(improve)} 판정은 "${improve.v.label}"입니다. AI 증명은 나의 증명보다 평균 ${Math.abs(gap.diff).toFixed(1)}점 ${higher(gap.diff)}고, 최종 증명은 AI 증명보다 ${Math.abs(beyond.diff).toFixed(1)}점 ${higher(beyond.diff)}습니다.`;
  const rows = [{ label: view.prop === 'all' ? '명제 전체' : `명제 ${view.prop}`, sub: `학생 ${a.students.length}명`, values: a.v, strong: true },
    ...(view.prop === 'all' ? a.byProp.filter((p) => p.n).map((p) => ({ label: `명제 ${p.prop}`, sub: `학생 ${p.n}명`, values: p.v })) : [])];
  const name = (c) => c.label;
  const table = dashTable(['비교', '변화', '판정', '평균 → 평균', '효과크기 dz', 'p (보정)'], a.comparisons.map((c, i) => ({ head: name(c), strong: !i, cells: [`<b>${s1(c.diff)}</b>`, verdictBadge(c.v), `${n1(c.pre)} → ${n1(c.post)}`, c.dz == null ? '–' : `${n2(c.dz)} <span class="dz-sub">${effectWord(c.dz)}</span>`, pText(c.d.pAdj)] })), '차시 사이의 점수 비교');
  const full = dashTable(['비교', '95% 신뢰구간', 't (자유도)', 'p', '윌콕슨 p (보정)', '순위 이연 상관 r', '오름/같음/내림'], a.comparisons.map((c) => ({ head: name(c), cells: [range(c), c.d.t ? `${n2(c.d.t.t)} (${c.d.t.df})` : '–', pText(c.d.t?.p), `${pText(c.d.w?.p)} (${pText(c.d.wAdj)})`, n2(c.d.w?.r), `${c.up}/${c.same}/${c.down}`] })), '차시 비교의 자세한 통계');
  const props = view.prop === 'all' ? a.byProp.filter((p) => p.change) : [];
  return dashCard({
    id: 'sc-stages',
    question: '차시마다 점수는 어떻게 달라졌나?',
    answer,
    note: paperNote('score', 'stagesNote', a, view),
    body: `${stageDots({ title: '차시별 평균 점수', note: '학생마다 평균을 낸 뒤 평균했습니다.', rows, high: RUBRIC_TOTAL })}
      ${forest({ title: '점수 차이와 95% 신뢰구간', rows: [...a.comparisons.map((c, i) => ({ label: c.label, sub: c.ask, value: c.diff, lo: c.lo, hi: c.hi, clear: c.lo > 0 || c.hi < 0, strong: !i })), ...props.map((p) => ({ label: `명제 ${p.prop}: 3차시 − 1차시`, sub: `학생 ${p.change.n}명`, value: p.change.diff, lo: p.change.lo, hi: p.change.hi, clear: p.change.lo > 0 || p.change.hi < 0 }))], digits: 1, left: '← 뒤 차시가 낮음', right: '뒤 차시가 높음 →', zeroName: '차이 없음' })}
      ${table}
      <p class="meta">세 비교는 홀름 방법으로 보정했습니다. 학생이 ${MIN_TEST}명보다 적으면 판정을 보류합니다.</p>
      ${foldTable('자세한 통계표(논문·보고서용)', full)}`,
  });
}

const BAND_LEVELS = BANDS.map((b, i) => ({ label: b.label, mark: '', tone: i + 1 }));
function distCard(a) {
  const d = distributions(a.rows);
  const answer = `8점 이상인 증명이 1차시 ${percentText(d[0].high)} → AI 증명 ${percentText(d[1].high)} → 최종 ${percentText(d[2].high)}입니다. 10점 만점은 ${d.map((x) => `${x.full}개`).join(' → ')}입니다.`;
  return dashCard({
    id: 'sc-dist',
    question: '점수 분포는 어떻게 옮겨 갔나?',
    answer,
    note: paperNote('score', 'distNote', a, d),
    body: `${stackedBars({ title: '증명 점수가 어느 구간에 몇 %인가', note: `증명(학생 × 명제) ${a.rows.length}개를 차시마다 같은 것끼리 셉니다.`, levels: BAND_LEVELS, groups: [{ label: '점수 구간', rows: d.map((x) => ({ label: STAGE_KEYS[x.stage - 1].short, shares: x.shares, counts: x.counts, value: percentText(x.high), sub: '8점 이상' })) }] })}
      ${dashTable(['차시', '평균', '중앙값', '표준편차', '8점 이상', '10점 만점', '증명 수'], d.map((x) => ({ head: stageName(x.stage), cells: [n1(x.mean), n1(x.median), n1(x.sd), percentText(x.high), `${x.full}개`, `${x.n}개`] })), '차시별 점수 분포 요약')}
      <p class="meta">여기의 평균은 증명마다 똑같이 센 값이라, 학생마다 먼저 평균을 낸 위의 값과 조금 다를 수 있습니다.</p>`,
  });
}

const MOVE_TONES = { kept: 4, fixed: 5, better: 3, still: 2, worse: 1 };
const MOVE_LEVELS = TRANSITIONS.map((t) => ({ label: t.label, mark: '', tone: MOVE_TONES[t.id] }));
function criteriaCard(a, crit, view) {
  const sorted = [...crit].sort((x, y) => y.change.diff - x.change.diff);
  const best = sorted[0];
  const low = [...crit].sort((x, y) => x.rate[3] - y.rate[3])[0];
  const lacking = crit.reduce((s, c) => s + c.lacking, 0);
  const repaired = crit.reduce((s, c) => s + c.repaired, 0);
  const clear = crit.filter((c) => c.change.v.id === 'clear' && c.change.diff > 0);
  const answer = `가장 많이 좋아진 기준은 ${best.title}(${signedNum(best.change.diff, 0)}%p)이고, 최종에서도 가장 낮은 기준은 ${low.title}(${pc(low.rate[3])})입니다. 1차시에 만점이 아니었던 항목 ${lacking}개 중 ${repaired}개(${share(repaired, lacking)})가 최종에서 만점이 됐습니다.${clear.length ? ` 보정 후에도 분명하게 오른 기준: ${clear.map((c) => c.title).join(', ')}.` : ''}`;
  const rows = a.rows.length;
  return dashCard({
    id: 'sc-criteria',
    question: '어떤 채점 기준이 좋아졌고, 무엇이 남았나?',
    answer,
    note: paperNote('score', 'criteriaNote', a, crit),
    body: `${stageDots({ title: `채점 기준별 달성률${view.prop === 'all' ? '' : `, 명제 ${view.prop}`}`, note: '기준마다 만점이 달라 만점을 100%로 바꿨습니다. 많이 좋아진 순서입니다.', rows: sorted.map((c) => ({ label: c.title, sub: `${c.max}점`, values: c.rate })), high: 100, unit: '%', digits: 0, deltaUnit: '%p' })}
      ${stackedBars({ title: '1차시에서 최종까지 증명마다 어떻게 움직였나(%)', note: '오른쪽 비율은 1차시에 만점이 아니었던 증명 가운데 최종에서 만점이 된 비율입니다.', levels: MOVE_LEVELS, wide: true, groups: [{ label: '채점 기준', rows: sorted.map((c) => ({ label: c.title, shares: c.moves.map((m) => (rows ? m / rows : 0)), counts: c.moves, value: share(c.repaired, c.lacking), sub: c.lacking ? `고침 ${c.repaired}/${c.lacking}` : '부족 없음' })) }] })}
      ${dashTable(['채점 기준', '변화(%p)', '판정', '1차시', 'AI', '최종', '95% 신뢰구간', 'p (보정)'], sorted.map((c) => ({ head: c.title, cells: [`<b>${signedNum(c.change.diff, 0)}</b>`, verdictBadge(c.change.v), pc(c.rate[1]), pc(c.rate[2]), pc(c.rate[3]), c.change.lo == null ? '–' : `${signedNum(c.change.lo, 0)} ~ ${signedNum(c.change.hi, 0)}`, pText(c.change.d.pAdj)] })), '채점 기준별 변화')}
      <p class="meta">검정은 학생마다 낸 달성률(1차시와 최종)을 짝지었고, 기준 ${crit.length}개를 홀름 방법으로 보정했습니다.</p>
      ${view.prop === 'all' ? `<h3 class="grade-sub__title">명제마다 무엇이 어려웠나: 1차시 → 최종 달성률</h3>
        ${heatTable({ head: ['채점 기준', ...[1, 2, 3].map((p) => `명제 ${p} (${a.rows.filter((r) => r.prop === p).length}개)`)], rows: heat(a.rows).map((r) => ({ label: r.title, cells: r.cells })), label: '명제와 채점 기준별 달성률' })}
        <p class="meta">${[1, 2, 3].map((p) => `명제 ${p}: ${paperProblem(p).title}`).join(' · ')}</p>` : ''}`,
  });
}

/** AI와의 격차를 얼마나 메웠나(AI 증명이 더 높았던 증명만) */
const closePct = (v) => (v == null ? '–' : `${Math.round(v * 100)}%`);
function closingBlock(ai) {
  const c = ai.closing;
  const behindText = c.behind.n
    ? `반대로 AI 증명이 나의 증명보다 낮았던 ${c.behind.n}개 가운데 최종이 처음보다 내려간 것은 ${c.behind.down}개${c.behind.toAi ? `(그 가운데 AI 점수 이하로 내려간 것 ${c.behind.toAi}개)` : ''}입니다.`
    : 'AI 증명이 나의 증명보다 낮았던 증명은 없습니다.';
  const sameText = c.same.n ? ` 두 점수가 같았던 ${c.same.n}개 가운데 최종이 오른 것은 ${c.same.up}개, 내려간 것은 ${c.same.down}개입니다.` : '';
  if (!c.n) {
    return `<h3 class="grade-sub__title" id="sc-ai-close">AI와의 격차를 얼마나 메웠나</h3>
      <p class="empty-text">AI 증명이 나의 증명보다 높았던 증명이 아직 없어 격차를 메운 정도를 계산하지 않았습니다.</p>
      <p class="meta">${escapeHtml(behindText + sameText)}</p>`;
  }
  const line = (head, x, strong = false) => ({ head, strong, cells: [`<b>${closePct(x.closure)}</b>`, `${x.n}개`, x.n ? `${x.gap.toFixed(1)}점` : '–', x.n ? signedNum(x.gained, 1) : '–'] });
  return `<h3 class="grade-sub__title" id="sc-ai-close">AI와의 격차를 얼마나 메웠나</h3>
    <p class="meta">AI 증명이 나의 증명보다 높았던 증명 ${c.n}개만 봅니다. 격차는 AI − 나, 메운 정도는 (최종 − 나) ÷ (AI − 나)입니다. 100%면 AI 점수까지, 100%를 넘으면 AI보다 높게 올라간 것입니다.</p>
    ${findings([
      { kicker: '전체로 본 메운 정도', value: closePct(c.closure), text: `격차의 합 가운데 최종에서 오른 점수의 합(평균 격차 ${c.gap.toFixed(1)}점, 평균 향상 ${signedNum(c.gained, 1)}점)`, tone: c.closure >= 1 - 1e-9 ? 'up' : 'info' },
      { kicker: '증명마다 메운 정도의 가운데 값', value: closePct(c.median), text: '증명 하나하나의 메운 정도를 줄 세웠을 때 가운데 값(중앙값). 몇몇 큰 값에 덜 흔들립니다.', tone: 'info' },
      { kicker: 'AI 점수 이상까지 올라간 증명', value: `${c.reached}개`, text: `${c.n}개 중 ${share(c.reached, c.n)}`, tone: c.reached / c.n >= 0.5 ? 'up' : 'weak' },
    ])}
    ${rateBars({ title: `격차가 있던 증명 ${c.n}개의 결과`, series: [{ key: 'v', label: '증명의 비율', tone: 'a' }], rows: c.kinds.map((k) => ({ label: k.label, values: { v: { k: k.count, n: c.n } } })) })}
    ${dashTable(['', '메운 정도', '증명 수', '평균 격차', '평균 향상'], [
      line('전체', c, true),
      ...c.bySize.map((x) => line(x.label, x)),
      ...c.byProp.map((x) => line(`명제 ${x.prop}`, x)),
    ], '격차를 메운 정도: 격차 크기와 명제별')}
    <p class="meta">${escapeHtml(behindText + sameText)} 증명 단위로 셌으므로 같은 학생의 증명이 여럿 들어 있습니다.</p>`;
}

function aiCard(a, ai) {
  const total = a.rows.length;
  const { shown, notShown, kept } = ai.all;
  const top = [...ai.patterns].sort((x, y) => y.count - x.count)[0];
  const answer = `가장 많은 모습은 "${top.label}"(${top.count}개, ${share(top.count, total)})입니다.${ai.closure == null ? '' : ` AI 증명이 더 높았던 ${ai.ahead}개에서 최종 증명은 그 차이의 ${Math.round(ai.closure * 100)}%만큼 올랐습니다.`} 1차시에 부족했던 항목 가운데 AI가 맞게 보여 준 것은 ${of(shown.k, shown.n)}, AI도 부족했던 것은 ${of(notShown.k, notShown.n)}가 최종에서 만점이 됐습니다.`;
  const bound = Math.max(2, Math.ceil(Math.max(...ai.points.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)])) / 2) * 2);
  return dashCard({
    id: 'sc-ai',
    question: '최종 증명은 AI를 따라갔나, 넘어섰나?',
    answer,
    note: paperNote('score', 'aiNote', a, ai),
    body: `${rateBars({ title: `증명 ${total}개를 세 점수의 모양으로 나누면`, series: [{ key: 'v', label: '증명의 비율', tone: 'a' }], rows: ai.patterns.map((p) => ({ label: p.label, values: { v: { k: p.count, n: total } } })) })}
      ${rateBars({ title: '1차시에 부족했던 것이 최종에서 만점이 된 비율: AI 증명이 보여 줬는지에 따라', series: [{ key: 'shown', label: 'AI 증명은 그 기준이 만점', tone: 'a' }, { key: 'notShown', label: 'AI 증명도 그 기준이 부족', tone: 'b' }], rows: [{ label: '모든 기준', strong: true, values: ai.all }, ...ai.by.map((x) => ({ label: x.title, values: x }))] })}
      <p class="meta">${kept.n ? `나는 만점이었는데 AI 증명이 부족했던 항목 ${kept.n}개 중 ${kept.k}개(${share(kept.k, kept.n)})는 최종에서도 만점을 지켰습니다.` : '나는 만점이었는데 AI 증명이 부족했던 항목은 없었습니다.'} 2차시 점수는 학생이 옮겨 적은 AI 증명의 점수라, 옮겨 적으며 빠뜨린 것도 들어 있습니다.</p>
      ${closingBlock(ai)}
      ${scatter({ title: 'AI와의 격차와 향상', note: '점 하나가 학생 한 명의 명제 하나입니다. 오른쪽일수록 AI 증명이 나의 증명보다 높았고, 위일수록 최종에서 많이 올랐습니다. 가로와 세로의 한 칸 길이가 같습니다. 점선(최종 = AI) 위의 점은 AI 점수까지 올라간 증명, 점선보다 위는 AI를 넘어선 증명, 점선과 가로 0선 사이는 격차를 일부만 메운 증명입니다.', points: ai.points, x: [-bound, bound], y: [-bound, bound], xLabel: '격차 (AI − 나)', yLabel: '향상 (최종 − 나)', square: true, diagonal: '최종 = AI 점수' })}`,
  });
}

const DONE_TONES = { complete: 5, partial: 3, none: 1 };
function formCard(a, view) {
  const f = forms(a.rows, view.source);
  const done = f.completeness;
  const complete = (x) => (x.n ? x.counts[0] / x.n : null);
  const w = f.follow;
  const answer = `끝까지 완성한 증명이 1차시 ${percentText(complete(done[0]))} → AI 증명 ${percentText(complete(done[1]))} → 최종 ${percentText(complete(done[2]))}입니다.${w.differ ? ` 나의 증명과 AI 증명의 방법이 달랐던 ${w.differ}개 중 최종에서 AI의 방법을 쓴 것은 ${w.toAi}개, 처음 방법을 지킨 것은 ${w.keptMine}개입니다.` : w.known ? ' 채점한 증명에서는 나의 증명과 AI 증명의 방법이 모두 같았습니다.' : ''}`;
  const methodRows = ACTUAL_METHOD_OPTIONS.map((o, i) => ({ head: o.label, cells: f.methods.map((m) => (m.n ? `${m.counts[i]}개 <span class="dz-sub">${share(m.counts[i], m.n)}</span>` : '–')) }));
  return dashCard({
    id: 'sc-form',
    question: '완성도와 증명 방법은 어떻게 달라졌나?',
    answer,
    note: paperNote('score', 'formNote', a, f, view),
    body: `${stackedBars({ title: '증명의 완성도(%)', levels: COMPLETENESS_OPTIONS.map((o) => ({ label: o.label, mark: '', tone: DONE_TONES[o.id] })), groups: [{ label: '완성도', rows: done.map((x) => ({ label: STAGE_KEYS[x.stage - 1].short, shares: x.counts.map((c) => (x.n ? c / x.n : 0)), counts: x.counts, value: percentText(complete(x)), sub: '완성' })) }] })}
      <div class="dash-split">
        <div class="dash-stack"><h3 class="grade-sub__title">실제로 쓴 증명 방법(채점자가 기록)</h3>
          ${dashTable(['방법', '1차시', 'AI', '최종'], methodRows, '차시별 실제 증명 방법')}</div>
        ${rateBars({ title: `방법이 달랐던 ${w.differ}개: 최종은 누구의 방법인가`, series: [{ key: 'v', label: '증명의 비율', tone: 'a' }], rows: [['AI 증명의 방법', w.toAi], ['나의 처음 방법', w.keptMine], ['둘 다 아닌 방법', w.other]].map(([label, k]) => ({ label, values: { v: { k, n: w.differ } } })) })}
      </div>
      <p class="meta">방법 비교는 세 차시의 방법을 모두 판단한 ${w.known}개로 합니다("판단 어려움"은 뺌). 나와 AI의 방법이 같았던 ${w.same}개 중 최종도 같은 방법인 것은 ${w.sameKept}개입니다.${view.source === 'avg' ? ' 점수 출처가 평균일 때 완성도와 방법은 채점자 1의 기록입니다.' : ''}</p>`,
  });
}

function judgeCard(items, view, usable) {
  const check = selfCheck(items, view.source, usable);
  const cal = calibration(items, view.source, usable);
  const { checked, unchecked } = check.all;
  const link = (x) => (x.link.rho == null ? `학생 ${LINK_MIN}명부터 계산` : x.link.lo > 0 ? '확신이 높을수록 점수도 높은 경향' : x.link.hi < 0 ? '확신이 높을수록 점수가 낮은 경향' : '관계가 있다고 말하기 어려움');
  const parts = [];
  if (checked.n || unchecked.n) parts.push(`1차시에 부족했던 항목 가운데 3차시에 스스로 체크한 것은 ${of(checked.k, checked.n)}, 체크하지 않은 것은 ${of(unchecked.k, unchecked.n)}가 최종에서 만점이 됐습니다.`);
  const last = cal[2];
  if (last.sure) parts.push(`최종 증명에 별 4~5개를 칠한 ${last.sure}개 가운데 5점 이하인 것은 ${last.over}개입니다.`);
  const levels = [1, 2, 3, 4, 5].map((level, i) => ({ label: `별 ${level}개`, sub: cal.map((x) => `${STAGE_KEYS[x.stage - 1].short} ${x.levels[i].n}`).join(' · '), values: Object.fromEntries(cal.map((x) => [x.stage, x.levels[i].score])) }));
  return dashCard({
    id: 'sc-judge',
    question: '학생의 판단은 맞았나? 스스로 찾은 보완할 점과 확신',
    answer: parts.join(' ') || '아직 비교할 수 있는 채점 결과가 없습니다.',
    note: paperNote('score', 'judgeNote', check, cal, view),
    body: `${check.n ? rateBars({ title: '1차시에 부족했던 것이 최종에서 만점이 된 비율: 스스로 체크했는지에 따라', note: `1차시와 3차시를 모두 채점했고 보완할 점에 표시가 있는 증명 ${check.n}개(학생 ${check.students}명)입니다.`, series: [{ key: 'checked', label: '보완할 점으로 체크함', tone: 'a' }, { key: 'unchecked', label: '체크하지 않음', tone: 'b' }], rows: [{ label: '짝이 있는 다섯 기준', strong: true, values: check.all }, ...check.by.map((x) => ({ label: x.check, sub: `채점 기준: ${x.title}`, values: x }))] }) : '<p class="empty-text">1차시와 3차시를 모두 채점하고 보완할 점에 표시한 증명이 아직 없습니다.</p>'}
      ${cal.some((x) => x.n) ? `${stageDots({ title: '칠한 별(확신)마다 실제 점수 평균', note: '아래 숫자는 차시마다 그 별을 칠한 채점한 증명의 수입니다. 수가 적은 칸의 평균은 크게 흔들립니다.', rows: levels, high: RUBRIC_TOTAL, delta: false })}
        ${dashTable(['차시', '증명 수', '순위 상관 ρ (학생)', '읽기', '별 4~5인데 5점 이하', '별 1~2인데 8점 이상'], cal.map((x) => ({ head: stageName(x.stage), cells: [`${x.n}개`, x.link.rho == null ? `– <span class="dz-sub">${x.students}명</span>` : `${n2(x.link.rho)} <span class="dz-sub">${x.students}명</span>`, escapeHtml(link(x)), of(x.over, x.sure), of(x.under, x.unsure)] })), '확신과 점수의 관계')}` : ''}
      <p class="meta">체크한 문구와 채점 기준이 완전히 같지는 않습니다. 체크하지 않은 항목도 AI 증명을 보며 고쳤을 수 있습니다. 확신과 보완할 점은 ${view.confirmed ? '확인한 답만' : '확인하지 않은 AI 판독도 포함해'} 셉니다.</p>`,
  });
}

function studentCard(a) {
  const st = a.students;
  const c = a.comparisons[0];
  const bands = startBands(st);
  const [low, , high] = bands;
  const answer = `${c.n}명 중 ${c.up}명(${share(c.up, c.n)})의 평균 점수가 올랐고 ${c.same}명은 같으며 ${c.down}명은 내렸습니다.${low.n && high.n ? ` 평균 향상은 1차시 4점 미만이던 ${low.n}명이 ${s1(low.diff)}, 8점 이상이던 ${high.n}명이 ${s1(high.diff)}입니다.` : ''}`;
  const bins = CHANGE_BINS.map((b) => ({ label: b.label, full: b.full, count: st.filter((s) => b.test(Math.round((s.v[3] - s.v[1]) * 1e9) / 1e9)).length }));
  const list = [...st].sort((x, y) => (y.v[3] - y.v[1]) - (x.v[3] - x.v[1]) || x.code.localeCompare(y.code));
  return dashCard({
    id: 'sc-students',
    question: '누가 올랐나? 처음 점수에 따라 달랐나?',
    answer,
    note: paperNote('score', 'studentNote', a, bands, bins),
    body: `<div class="dash-split">
        ${pairPlot({ title: '1차시 평균과 최종 평균', note: '점 하나(숫자는 겹친 학생 수)가 학생입니다. 대각선 위쪽은 최종이 높은 학생입니다.', points: st.map((s) => ({ x: s.v[1], y: s.v[3], label: s.code })), low: 0, high: RUBRIC_TOTAL, xName: '1차시', yName: '최종' })}
        ${columns({ title: '평균 향상이 어느 정도인 학생이 몇 명인가', bins: bins.map((b) => ({ ...b, tip: `${b.full}: ${b.count}명` })), unit: '명', axisLabel: '최종 평균 − 1차시 평균' })}
      </div>
      <h3 class="grade-sub__title">처음 점수에 따라</h3>
      ${dashTable(['처음 점수', '학생 수', '평균 향상', '1차시', 'AI', '최종', '오른 학생'], bands.map((b) => ({ head: b.label, cells: [`${b.n}명`, `<b>${s1(b.diff)}</b>`, n1(b.v[1]), n1(b.v[2]), n1(b.v[3]), b.n ? `${b.up}명 (${share(b.up, b.n)})` : '–'] })), '처음 점수별 변화')}
      ${notice('warn', '낮았던 학생이 더 오른 것을 효과라고 하기는 어렵습니다', `1차시 점수가 낮을수록 오를 수 있는 점수가 많고(${RUBRIC_TOTAL}점이 끝), 처음에 유난히 낮았던 점수는 다음에 평균 쪽으로 돌아오기 쉽습니다.`)}
      <details class="disclosure"><summary>학생별 점수 표(${st.length}명, 많이 오른 순서)</summary>
        ${dashTable(['연구 번호', '반', '명제 수', '1차시', 'AI', '최종', '최종 − 1차시'], list.map((s) => ({ head: s.code, cells: [`${s.klass}반`, `${s.n}개`, n1(s.v[1]), n1(s.v[2]), n1(s.v[3]), `<a href="#/admin/paper/students/${escapeHtml(s.code)}">${s1(s.v[3] - s.v[1])}</a>`] })), '학생별 점수')}
        <p class="meta">마지막 열의 값을 누르면 그 학생의 결과 화면으로 갑니다.</p>
      </details>`,
  });
}

function robustCard(allItems, a, view) {
  const r = robustness(allItems, view.source);
  const have = r.sources.filter((x) => x.c);
  const positive = have.filter((x) => x.c.lo > 0).length;
  const seen = aiSeenShare(a.rows);
  const answer = have.length <= 1
    ? '지금은 점수 출처가 하나뿐이라 채점자를 바꿔도 같은지 확인할 수 없습니다. 블라인드 채점(채점자 2·3)이 쌓이면 여기에 비교가 나옵니다.'
    : `채점 자료가 있는 점수 출처 ${have.length}가지 중 ${positive}가지에서 향상의 95% 신뢰구간이 0보다 큽니다.`;
  const [c9, c10] = r.classes;
  return dashCard({
    id: 'sc-robust',
    question: '이 결과를 얼마나 믿을 수 있나?',
    answer,
    note: paperNote('score', 'robustNote', r, have, seen, view),
    body: `${forest({ title: '최종 − 1차시: 점수 출처별', note: '출처마다 채점한 증명이 달라 학생 수가 다를 수 있습니다.', rows: have.map((x) => ({ label: x.label, sub: `학생 ${x.c.n}명`, value: x.c.diff, lo: x.c.lo, hi: x.c.hi, clear: x.c.lo > 0 || x.c.hi < 0, strong: x.id === view.source })), digits: 1, left: '← 1차시가 높음', right: '최종이 높음 →', zeroName: '차이 없음' })}
      <h3 class="grade-sub__title">9반과 10반의 향상 비교</h3>
      ${dashTable(['반', '학생 수', '1차시 평균', '최종 평균', '평균 향상'], [c9, c10].map((x) => ({ head: `${x.klass}반`, cells: [`${x.n}명`, n1(x.c?.pre), n1(x.c?.post), `<b>${s1(x.c?.diff)}</b>`] })), '반별 향상')}
      <p class="meta">${r.test ? `두 반의 향상이 다른지 본 맨휘트니 검정의 p는 ${pText(r.test.p)}입니다. 반마다 학생이 적으면 작은 차이는 알아내기 어렵습니다.` : '두 반 모두 채점한 학생이 3명 이상이면 차이를 검정합니다.'} 이 칸의 반 비교는 위의 반 조건과 상관없이 두 반을 모두 씁니다.</p>
      <h3 class="grade-sub__title">채점자 1이 AI 채점을 본 증명</h3>
      ${dashTable(['차시', '채점자 1이 채점', '그중 AI 채점을 봄'], seen.map((x) => ({ head: stageName(x.stage), cells: [`${x.n}개`, of(x.seen, x.n)] })), 'AI 채점을 본 증명의 비율')}
      <p class="meta">채점자 1은 차시를 알고 채점했고 AI 채점을 볼 수 있었습니다. 차시마다 본 비율이 다르면 차시 차이에 그 영향이 섞일 수 있습니다. 차시를 모르고 채점한 블라인드 점수와 비교해 보세요.</p>`,
  });
}

function terms(a) {
  const c = a.comparisons[0];
  return [
    { name: '평균 점수', mean: `루브릭 ${DEFAULT_RUBRIC.length}개 기준의 합(${RUBRIC_TOTAL}점 만점)을 학생마다 평균 낸 뒤, 학생들의 값을 다시 평균 냈습니다.`, read: '한 학생이 명제 3개를 증명했으므로 증명 하나하나를 다른 학생처럼 세지 않기 위한 방법입니다.', here: `1차시 ${n1(a.v[1])}, AI 증명 ${n1(a.v[2])}, 최종 ${n1(a.v[3])}점입니다.` },
    { name: '향상과 격차', mean: '향상은 최종(3차시) 점수에서 1차시 점수를 뺀 값, 격차는 AI 증명(2차시) 점수에서 1차시 점수를 뺀 값입니다.', read: '+이면 뒤의 것이 높습니다.', here: `향상 ${s1(c.diff)}, 격차 ${s1(a.comparisons[1].diff)}점입니다.` },
    { name: '95% 신뢰구간', mean: '학생을 10,000번 다시 뽑아 구한, 평균 차이가 놓일 만한 범위입니다(부트스트랩).', read: '범위 전체가 0보다 크면 올랐다고 볼 근거가 있고, 0을 사이에 두면 오르지 않았을 가능성도 남습니다.', here: `향상의 구간은 ${range(c)}입니다.` },
    { name: '효과크기 dz', mean: '평균 차이를 "학생마다의 차이가 흩어진 정도"로 나눈 값입니다.', read: '대략 0.2는 작음, 0.5는 중간, 0.8 이상은 큼이라고 부르는 어림 기준이 있습니다.', here: c.dz == null ? '' : `향상의 dz는 ${n2(c.dz)}(${effectWord(c.dz)})입니다.` },
    { name: 'p값과 홀름 보정', mean: 'p는 실제로는 차이가 없다고 가정할 때 지금만큼 큰 차이가 우연히 나올 확률입니다. 여러 비교를 함께 하면 우연히 작은 p가 나오기 쉬워 홀름 방법으로 더 엄격하게 고칩니다.', read: '"p (보정)"이 .05보다 작으면 여러 번 비교한 것을 감안해도 남는 결과입니다.', here: c.d.t ? `향상의 t 검정 p는 ${pText(c.d.t.p)}, 보정하면 ${pText(c.d.pAdj)}입니다.` : '' },
    { name: '윌콕슨 부호순위 검정', mean: '평균 대신 차이의 순위로 하는 검정입니다. 점수가 정규분포라고 보기 어려울 때 t 검정과 함께 봅니다.', read: '두 검정의 결론이 같으면 계산 방법에 덜 흔들리는 결과입니다.', here: c.d.w ? `향상의 윌콕슨 p는 ${pText(c.d.w.p)}입니다.` : '' },
    { name: '판정', mean: `신뢰구간이 0을 지나지 않고 두 검정의 보정한 p가 모두 .05보다 작으면 "분명한", 일부만 만족하면 "근거는 약함"입니다. 학생이 ${MIN_TEST}명보다 적으면 보류합니다.`, read: '"분명한"은 우연으로 보기 어렵다는 뜻이지, 크다거나 AI 때문이라는 뜻이 아닙니다.', here: `향상의 판정은 "${c.v.label}"입니다.` },
    { name: '달성률 (%)', mean: '채점 기준의 점수를 그 기준의 만점으로 나눈 비율입니다.', read: '3점짜리 기준과 1점짜리 기준을 같은 눈금에서 비교할 수 있습니다.', here: '' },
    { name: '만점으로 고침', mean: '1차시에 만점이 아니었던 기준이 최종 증명에서 만점이 된 것입니다.', read: '"올랐지만 아직 부족"은 3점 만점인 논리적 타당성처럼 여러 단계가 있는 기준에서만 나옵니다.', here: '' },
    { name: '격차를 메운 정도', mean: 'AI 증명이 나의 증명보다 높았던 증명만 모아, (최종 − 나의 증명)의 합을 (AI − 나의 증명)의 합으로 나눈 값입니다.', read: '100%는 평균적으로 AI 점수만큼 올랐다는 뜻이고, 100%보다 크면 AI를 넘은 것, 0보다 작으면 오히려 내려간 것입니다.', here: '' },
    { name: '확신(별)과 순위 상관 ρ', mean: '학생이 활동지에 칠한 별(1~5)과 채점 점수가 함께 오르내리는 정도를 학생별 평균으로 계산합니다.', read: '+1에 가까우면 확신이 높은 학생의 점수가 높고, 0이면 관계가 보이지 않습니다. 상관은 원인을 뜻하지 않습니다.', here: '' },
    { name: '평균으로의 회귀', mean: '처음에 유난히 낮거나 높았던 값은 다시 재면 평균에 가까워지기 쉬운 현상입니다.', read: '1차시 점수가 낮은 학생이 많이 오른 것을 모두 효과라고 해석하면 안 되는 까닭입니다.', here: '' },
  ];
}

const CAUTION = `${FINAL_CAUTION} 비교 집단이 없고, 2차시 점수는 학생이 옮겨 적은 AI 증명의 점수입니다. 점수는 채점자의 판단이며, 검정과 추가 분석은 결과를 본 뒤에 더한 탐색 분석입니다. 채점이 늘면 값이 바뀝니다.`;

/** 증명 점수 탭. all: 모든 항목, view: { klass, prop, source, confirmed }, usable(id): 확인한 답 조건 */
export function scoreSection(all, view, usable) {
  const byProp = all.filter((i) => view.prop === 'all' || i.prop === view.prop);
  const items = byProp.filter((i) => view.klass === 'all' || String(Number(i.class)) === view.klass);
  const cov = coverage(items, view.source);
  const a = scoreAnalysis(items, view.source);
  const title = `<h2 id="pa-score" class="visually-hidden">증명 점수 (${RUBRIC_TOTAL}점 만점${view.prop === 'all' ? '' : `, 명제 ${view.prop}`}, ${escapeHtml(sourceName(view.source))})</h2>`;
  if (!a.rows.length) {
    return `<div class="dash">${title}${toolbar(view)}${coverageBox(cov)}
      ${notice('eye', '아직 차시를 비교할 점수가 없습니다', '한 학생의 같은 명제를 1~3차시 모두 채점하면 여기에 결과가 나옵니다.')}
      ${cov.graded ? judgeCard(items, view, usable) : ''}</div>`;
  }
  const crit = criteria(a.rows);
  const ai = aiRelation(a.rows);
  return `<div class="dash">${title}
    ${toolbar(view)}
    ${hero(a)}
    ${a.students.length < 20 ? notice('warn', `학생 ${a.students.length}명의 결과입니다`, '채점한 학생이 적어 전체 학생의 경향으로 볼 수 없습니다. 채점이 늘어나면 결과도 바뀝니다.') : ''}
    ${highlights(a, crit, ai)}
    ${coverageBox(cov)}
    ${jumpBar([['sc-stages', '차시 비교'], ['sc-dist', '점수 분포'], ['sc-criteria', '채점 기준'], ['sc-ai', 'AI와 최종'], ['sc-form', '완성도·방법'], ['sc-judge', '학생의 판단'], ['sc-students', '학생별'], ['sc-robust', '결과 확인'], ['sc-terms', '용어 설명']])}
    ${stagesCard(a, view)}
    ${distCard(a)}
    ${criteriaCard(a, crit, view)}
    ${aiCard(a, ai)}
    ${formCard(a, view)}
    ${judgeCard(items, view, usable)}
    ${studentCard(a)}
    ${robustCard(byProp, a, view)}
    ${notice('eye', '결과를 읽을 때 주의할 점', CAUTION)}
    ${glossary('sc-terms', '용어 설명: 이 숫자들은 무엇을 뜻하나요? (눌러서 열기·접기)', terms(a))}
  </div>`;
}

/** 한눈에 보기의 점수 칸. 점수 탭과 같은 계산을 쓴다(반·점수 출처 조건을 따름) */
export function scoreOverviewCard(items, source, href) {
  const head = `<div class="section-head"><h2 id="ov-score" class="section-title">증명 점수</h2><a class="button button--ghost button--small" href="${href}">자세히 보기</a></div>`;
  const a = scoreAnalysis(items, source);
  if (!a.rows.length) return `<article class="panel an-card an-card--wide" aria-labelledby="ov-score">${head}<p class="empty-text">한 학생의 같은 명제를 1~3차시 모두 채점하면 여기에 결과가 나옵니다(나 → AI → 최종). 지금까지 채점한 증명은 ${coverage(items, source).graded}개입니다.</p></article>`;
  const c = a.comparisons[0];
  const crit = criteria(a.rows);
  const ai = aiRelation(a.rows);
  const best = [...crit].sort((x, y) => y.change.diff - x.change.diff)[0];
  const low = [...crit].sort((x, y) => x.rate[3] - y.rate[3])[0];
  const answer = `${improveText(c)} 가장 많이 좋아진 채점 기준은 ${best.title}(${signedNum(best.change.diff, 0)}%p)이고, 최종에서도 가장 낮은 것은 ${low.title}(${pc(low.rate[3])})입니다.${ai.closure == null ? '' : ` AI와의 격차는 ${Math.round(ai.closure * 100)}%만큼 메웠습니다.`}`;
  return `<article class="panel an-card an-card--wide" aria-labelledby="ov-score">${head}
    <p class="dash-card__answer">${escapeHtml(answer)}</p>
    ${explainFold(paperNote('score', 'scoreOverviewNote'), '이 칸 풀어 읽기: 무엇을 보여 주나요?')}
    <div class="ov-survey ov-score">
      <div class="dash-hero__main"><span class="dash-hero__eyebrow">평균 점수 (${RUBRIC_TOTAL}점 만점) · 나 → AI → 최종</span>${bigStages(a.v)}
        <span class="dash-hero__badges"><span class="dz-delta dz-delta--big ${c.diff >= 0 ? 'is-up' : 'is-down'}">${s1(c.diff)}</span>${verdictBadge(c.v)}</span>
        <p class="meta">세 차시를 모두 채점한 학생 ${a.students.length}명, 학생별 명제 ${a.rows.length}개.</p></div>
      ${stageDots({ title: '채점 기준별 달성률', rows: crit.map((x) => ({ label: x.title, values: x.rate })), high: 100, unit: '%', digits: 0, deltaUnit: '%p' })}
    </div>
    <p class="meta">${a.students.length < 20 ? `학생 ${a.students.length}명의 결과라 채점이 늘면 바뀝니다. ` : ''}${FINAL_CAUTION}</p>
  </article>`;
}

const csvValue = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : '') : v ?? '');
/** 점수 결과표: 비교·채점 기준·명제의 묶은 값(학생별 값은 넣지 않음) */
export function scoreCsv(items, source) {
  const a = scoreAnalysis(items, source);
  const head = ['구분', '이름', '학생 수', '1차시', 'AI(2차시)', '최종(3차시)', '비교', '차이', '95% 구간 아래', '95% 구간 위', '효과크기 dz', 't', 'p', 'p 홀름 보정', '윌콕슨 p', '오름', '같음', '내림', '판정'];
  const test = (c) => (c ? [c.diff, c.lo, c.hi, c.dz, c.d.t?.t, c.d.t?.p, c.d.pAdj, c.d.w?.p, c.up, c.same, c.down, c.v.label] : []);
  const rows = [
    ...a.comparisons.map((c) => ['차시 비교(점)', '전체', c.n, a.v[1], a.v[2], a.v[3], c.label, ...test(c)]),
    ...a.byProp.filter((p) => p.change).map((p) => ['명제(점)', `명제 ${p.prop}`, p.change.n, p.v[1], p.v[2], p.v[3], '3차시 − 1차시', ...test(p.change)]),
    ...(a.rows.length ? criteria(a.rows).map((c) => ['채점 기준(달성률 %)', c.title, c.change.n, c.rate[1], c.rate[2], c.rate[3], '3차시 − 1차시', ...test(c.change)]) : []),
  ];
  return toCsv([head, ...rows.map((r) => head.map((_, i) => csvValue(r[i])))]);
}
/** 학생 × 명제의 차시별 점수(연구 번호만) */
export function scoreStudentsCsv(items, source) {
  const { rows } = scoreAnalysis(items, source);
  const head = ['연구 번호', '반', '명제', ...PAPER_STAGES.map((s) => `${s.short} 합계`), '최종 − 1차시', ...PAPER_STAGES.flatMap((s) => DEFAULT_RUBRIC.map((c) => `${s.short} ${c.title}`))];
  return toCsv([head, ...[...rows].sort((x, y) => x.code.localeCompare(y.code) || x.prop - y.prop).map((r) => [r.code, r.klass, r.prop, r.s[1], r.s[2], r.s[3], r.s[3] - r.s[1], ...[1, 2, 3].flatMap((n) => DEFAULT_RUBRIC.map((c) => r.c[n][c.id]))].map(csvValue))]);
}
