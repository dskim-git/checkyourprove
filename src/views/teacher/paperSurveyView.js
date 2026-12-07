// 연구 분석 > 사전·사후 설문 (2026-12-04 개편)과 "한눈에 보기"의 설문 요약.
// 평균·신뢰구간은 미리 계산한 통계(paperStats/survey), 검정·분포·학생별 분석은 학생별 응답(paperSurveys)으로 화면에서 계산한다.
// 화면과 CSV에는 연구 번호만 쓴다. 이 화면의 계산은 어디에도 저장하거나 보내지 않는다.

import { toCsv } from '../../services/paperAnalysis.js';
import { studentSummaries } from '../../services/paperStudents.js';
import { classCompare, correlation, effectWord, LINK_MIN, pText, surveyDetail, verdict } from '../../services/paperSurveyStats.js';
import { columns } from '../../ui/charts.js';
import { notice } from '../../ui/components.js';
import { choiceChips, dashCard, dashTable, dumbbell, explainFold, findings, foldTable, forest, glossary, josa, jumpBar, likertBars, pairPlot, percentText, signedNum, verdictBadge } from '../../ui/dashboard.js';
import { escapeHtml } from '../../ui/dom.js';
import { paperNote } from './paperNotes.js';

const n2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–'); // 변화가 모두 같으면 dz처럼 계산할 수 없는 값이 있다
const range = (f) => `${signedNum(f.lo)} ~ ${signedNum(f.hi)}`;
const itemName = (name) => name.replace(/^(\d+\.\s*)나는\s+/, '$1');
const joinNames = (list) => list.map((x) => `${x.name}(${signedNum(x.diff)})`).join(', ');

const pickSet = (survey, setId) => survey.sets.find((s) => s.id === setId) ?? survey.sets[0];

/** 묶음 하나의 계산: 하위요인마다 { …미리 계산한 값, d: 추가 분석, v: 판정 } */
function build(survey, surveys, setId) {
  const set = pickSet(survey, setId);
  const detail = surveyDetail(surveys, set);
  const row = (kind) => (f, i) => {
    const d = detail?.[kind][i] ?? null;
    return { ...f, d, v: verdict(f, d) };
  };
  const [all, ...factors] = set.factors.map(row('factors'));
  return { set, detail, all, factors, items: set.items.map(row('items')) };
}

/** 하위요인의 판정을 한 문장으로 */
function factorSentence(factors) {
  const of = (id, up) => factors.filter((f) => f.v.id === id && (up == null || f.diff >= 0 === up));
  const parts = [];
  const rose = of('clear', true);
  const fell = of('clear', false);
  const weak = of('weak');
  const unsure = of('unsure');
  if (rose.length) parts.push(`${joinNames(rose)}${josa(rose.at(-1).name, ['은', '는'])} 분명하게 올랐습니다.`);
  if (fell.length) parts.push(`${joinNames(fell)}${josa(fell.at(-1).name, ['은', '는'])} 분명하게 내렸습니다.`);
  if (weak.length) parts.push(`${joinNames(weak)}${josa(weak.at(-1).name, ['은', '는'])} 변화가 보이지만 근거가 약합니다.`);
  if (unsure.length) parts.push(`${joinNames(unsure)}${josa(unsure.at(-1).name, ['은', '는'])} 변화가 있다고 말하기 어렵습니다.`);
  return parts.join(' ');
}

const headlineText = (all) => `전체 20문항 평균이 사전보다 사후에 ${Math.abs(all.diff).toFixed(2)}점 ${all.diff >= 0 ? '높았습니다' : '낮았습니다'}.`;
const headlineWhy = (all) => ({
  clear: `95% 신뢰구간(${range(all)})이 0을 지나지 않아, 우연만으로 보기는 어려운 변화입니다.`,
  weak: `95% 신뢰구간(${range(all)})이나 검정 가운데 하나가 기준에 못 미쳐 근거가 약합니다.`,
  unsure: `95% 신뢰구간(${range(all)})이 0에 걸쳐 있어 변화가 있다고 말하기 어렵습니다.`,
}[all.v.id]);

const bigChange = (all) => `<div class="dash-hero__main">
    <span class="dash-hero__eyebrow">전체 평균 (5점 만점)</span>
    <span class="dash-hero__value"><span class="dash-hero__from">${n2(all.pre)}</span><span aria-hidden="true">→</span><span class="visually-hidden">에서</span><span>${n2(all.post)}</span></span>
    <span class="dash-hero__badges"><span class="dz-delta dz-delta--big ${all.diff >= 0 ? 'is-up' : 'is-down'}">${signedNum(all.diff)}</span>${verdictBadge(all.v)}</span>
  </div>`;

function hero(b) {
  const { all, set } = b;
  const chips = [
    ['사전·사후를 모두 낸 학생', `${set.n}명`, set.label],
    ['효과크기 dz', n2(all.dz), `크기: ${effectWord(all.dz)}`],
    ...(all.d?.t ? [['대응표본 t 검정 p', pText(all.d.t.p), `윌콕슨 검정 p ${pText(all.d.w?.p)}`]] : []),
    ['평균이 오른 학생', `${all.up}명`, `${percentText(all.up / all.n)} · 같음 ${all.same}, 내림 ${all.down}명`],
  ];
  return `<section class="panel dash-hero" aria-labelledby="sv-hero">
    <h2 id="sv-hero" class="dash-hero__title">${escapeHtml(headlineText(all))}</h2>
    <div class="dash-hero__body">${bigChange(all)}
      <dl class="dash-hero__chips">${chips.map(([k, v, sub]) => `<div><dt>${escapeHtml(k)}</dt><dd><b>${escapeHtml(v)}</b><span>${escapeHtml(sub)}</span></dd></div>`).join('')}</dl>
    </div>
    <p class="dash-hero__why">${escapeHtml(headlineWhy(all))} 다만 비교 집단이 없어 수업이나 AI 때문이라고 단정할 수는 없습니다.</p>
  </section>`;
}

function highlights(b) {
  const { all, factors } = b;
  const top = [...factors].sort((x, y) => y.diff - x.diff)[0];
  const open = factors.filter((f) => f.v.id !== 'clear');
  const list = [
    { kicker: '가장 크게 오른 영역', value: signedNum(top.diff), text: `${top.name} · ${top.v.label} · 효과크기 ${effectWord(top.dz)}(${n2(top.dz)})`, tone: top.v.id === 'clear' ? 'up' : 'weak' },
    open.length
      ? { kicker: '조심해서 말할 영역', value: `${open.length}개`, text: open.map((f) => `${f.name}: ${f.v.label}`).join(' / '), tone: 'weak' }
      : { kicker: '조심해서 말할 영역', value: '없음', text: '네 영역 모두 변화가 분명합니다.', tone: 'up' },
  ];
  if (all.d) {
    const { dist, ceiling } = all.d;
    list.push(
      { kicker: '"그렇다" 이상(4·5점) 응답', value: `${percentText(dist.pre.agree)} → ${percentText(dist.post.agree)}`, text: `전체 20문항의 응답 가운데 ${signedNum((dist.post.agree - dist.pre.agree) * 100, 0)}%p`, tone: 'info' },
      { kicker: '사전부터 높았던 학생', value: percentText(ceiling.pre), text: `사전 평균이 4.5점 이상. 5점이 끝이라 더 오르기 어렵습니다(사후에는 ${percentText(ceiling.post)}).`, tone: 'info' },
    );
  }
  return findings(list);
}

function factorCard(b) {
  const rows = [b.all, ...b.factors];
  const label = (f, i) => (i ? f.name : '전체 20문항');
  const head = ['영역', '변화', '판정', '사전 → 사후', '효과크기 dz', 'p (보정)']; // 좁은 화면에서도 변화와 판정이 먼저 보이게
  const body = rows.map((f, i) => ({ head: label(f, i), strong: !i, cells: [`<b>${signedNum(f.diff)}</b>`, verdictBadge(f.v), `${n2(f.pre)} → ${n2(f.post)}`, `${n2(f.dz)} <span class="dz-sub">${effectWord(f.dz)}</span>`, pText(f.d?.pAdj)] }));
  const full = ['영역', '사전 평균 (표준편차)', '사후 평균 (표준편차)', '95% 신뢰구간', 't (자유도)', 'p', '윌콕슨 p (보정)', '순위 이연 상관 r', '정규화 향상도 g', '오름/같음/내림', '신뢰도 α 사전/사후'];
  const fullRows = rows.map((f, i) => ({ head: label(f, i), strong: !i, cells: [`${n2(f.pre)} (${n2(f.preSd)})`, `${n2(f.post)} (${n2(f.postSd)})`, range(f), f.d?.t ? `${n2(f.d.t.t)} (${f.d.t.df})` : '–', pText(f.d?.t?.p), `${pText(f.d?.w?.p)} (${pText(f.d?.wAdj)})`, n2(f.d?.w?.r), n2(f.d?.gain), `${f.up}/${f.same}/${f.down}`, f.aPre == null ? '–' : `${n2(f.aPre)} / ${n2(f.aPost)}`] }));
  return dashCard({
    id: 'sv-factors',
    question: '어느 영역이 얼마나 올랐나?',
    answer: factorSentence(b.factors),
    note: paperNote('survey', 'factorNote', b),
    body: `${dumbbell({ title: '사전 평균과 사후 평균', rows: rows.map((f, i) => ({ label: label(f, i), pre: f.pre, post: f.post, strong: !i })) })}
      ${forest({ title: '평균 변화(사후 − 사전)와 95% 신뢰구간', note: '선이 0을 지나지 않으면 변화의 방향을 어느 정도 믿을 수 있습니다.', rows: rows.map((f, i) => ({ label: label(f, i), sub: `효과크기 ${effectWord(f.dz)}`, value: f.diff, lo: f.lo, hi: f.hi, clear: f.lo > 0 || f.hi < 0, strong: !i })), left: '← 사전이 높음', right: '사후가 높음 →' })}
      ${dashTable(head, body, '영역별 설문 결과')}
      <p class="meta">판정은 신뢰구간이 0을 지나지 않고 t 검정과 윌콕슨 검정의 보정한 p가 모두 .05보다 작으면 "분명한", 일부만 만족하면 "근거는 약함"입니다. 네 영역은 홀름 방법으로 보정했습니다. 네 영역 구분이 학생들의 응답에도 나타나는지는 연구 분석 > 설문 구조(CFA)에서 점검합니다(영역끼리 많이 겹치면 영역별 차이는 조심해서 읽습니다).</p>
      ${foldTable('자세한 통계표(논문·보고서용)', dashTable(full, fullRows, '영역별 자세한 통계'))}`,
  });
}

function distributionCard(b) {
  if (!b.all.d) return '';
  const rows = [b.all, ...b.factors];
  const groups = rows.map((f, i) => ({
    label: i ? f.name : '전체 20문항',
    change: f.d.dist.post.agree - f.d.dist.pre.agree,
    rows: [['사전', f.d.dist.pre], ['사후', f.d.dist.post]].map(([label, d]) => ({ label, ...d })),
  }));
  const subs = groups.slice(1);
  const best = [...subs].sort((x, y) => y.change - x.change)[0];
  const worst = [...subs].sort((x, y) => x.change - y.change)[0];
  const all = groups[0];
  const answer = `"그렇다" 이상으로 답한 비율이 전체에서 ${percentText(all.rows[0].agree)} → ${percentText(all.rows[1].agree)}로 ${all.change >= 0 ? '늘었습니다' : '줄었습니다'}. 영역 가운데 ${best.label}${josa(best.label, ['이', '가'])} 가장 높은 변화(${signedNum(best.change * 100, 0)}%p), ${worst.label}${josa(worst.label, ['이', '가'])} 가장 낮은 변화(${signedNum(worst.change * 100, 0)}%p)를 보였습니다.`;
  return dashCard({
    id: 'sv-dist',
    question: '응답은 어느 쪽으로 옮겨 갔나?',
    answer,
    note: paperNote('survey', 'distributionNote', b),
    body: `${likertBars({ title: '1~5점 응답이 차지하는 비율(%)', note: '영역에 속한 문항의 응답을 모두 모아 센 비율입니다. 평균이 같아도 분포는 다를 수 있습니다.', groups })}`,
  });
}

function itemCard(b) {
  const sorted = [...b.items].sort((x, y) => y.diff - x.diff);
  const factorOf = (f) => b.factors.find((x) => x.items?.includes(b.items.indexOf(f) + 1))?.name ?? '';
  const clear = b.items.filter((f) => f.v.id === 'clear');
  const up = b.items.filter((f) => f.diff > 0).length;
  const numbers = (list) => list.map((f) => b.items.indexOf(f) + 1).join(', ');
  const answer = `${up === b.items.length ? `${b.items.length}문항 모두 평균이 올랐습니다.` : `${b.items.length}문항 중 ${up}문항의 평균이 올랐습니다.`} ${b.all.d ? (clear.length ? `문항 ${b.items.length}개를 한꺼번에 비교하는 것을 보정해도 분명한 것은 ${clear.length}개(문항 ${numbers(clear)})입니다.` : `문항 ${b.items.length}개를 한꺼번에 비교하는 것을 보정하면 한 문항만으로 분명하다고 할 것은 없습니다.`) : ''}`;
  const head = ['문항', '변화', '판정', '사전 → 사후', '영역', '95% 신뢰구간', '효과크기 dz', 'p (보정)', '4·5점 비율'];
  const rows = sorted.map((f) => ({ head: itemName(f.name), cells: [`<b>${signedNum(f.diff)}</b>`, verdictBadge(f.v), `${n2(f.pre)} → ${n2(f.post)}`, escapeHtml(factorOf(f)), range(f), n2(f.dz), pText(f.d?.pAdj), f.d ? `${percentText(f.d.dist.pre.agree)} → ${percentText(f.d.dist.post.agree)}` : '–'] }));
  return dashCard({
    id: 'sv-items',
    question: '어떤 문항이 많이 올랐나?',
    answer,
    note: paperNote('survey', 'itemNote', b),
    body: `<div class="dz-wide">${dumbbell({ title: '가장 많이 오른 5문항', rows: sorted.slice(0, 5).map((f) => ({ label: itemName(f.name), pre: f.pre, post: f.post })) })}
      ${dumbbell({ title: '가장 적게 오른 5문항', rows: sorted.slice(-5).reverse().map((f) => ({ label: itemName(f.name), pre: f.pre, post: f.post })) })}</div>
      <details class="disclosure"><summary>${b.items.length}문항 모두 보기(변화가 큰 순서)</summary>
        <div class="dz-wide">${forest({ title: '문항별 평균 변화와 95% 신뢰구간', note: '여기의 신뢰구간은 문항 수를 보정하지 않은 것입니다. 보정한 판정은 아래 표를 보세요.', rows: sorted.map((f) => ({ label: itemName(f.name), sub: factorOf(f), value: f.diff, lo: f.lo, hi: f.hi, clear: f.lo > 0 || f.hi < 0 })), left: '← 사전이 높음', right: '사후가 높음 →' })}</div>
        ${dashTable(head, rows, '문항별 설문 결과')}
      </details>`,
  });
}

function studentCard(b) {
  const { detail, all } = b;
  if (!detail) return '';
  const { students, bands, bins } = detail;
  const [low, , high] = bands;
  const answer = `${all.n}명 중 ${all.up}명(${percentText(all.up / all.n)})의 평균이 올랐고 ${all.same}명은 같으며 ${all.down}명은 내렸습니다.${low.n && high.n ? ` 평균 변화는 사전 3.5점 미만이던 ${low.n}명이 ${signedNum(low.diff)}, 4.5점 이상이던 ${high.n}명이 ${signedNum(high.diff)}입니다.` : ''}`;
  return dashCard({
    id: 'sv-students',
    question: '누가 올랐나? 학생 한 명씩 보기',
    answer,
    note: paperNote('survey', 'studentNote', b),
    body: `<div class="dash-split">
        ${pairPlot({ title: '사전 평균과 사후 평균', note: '점 하나(숫자는 겹친 학생 수)가 학생입니다. 대각선 위쪽은 사후가 높은 학생입니다.', points: students.map((s) => ({ x: s.pre, y: s.post, label: s.code })) })}
        ${columns({ title: '평균 변화가 어느 정도인 학생이 몇 명인가', bins: bins.map((x) => ({ label: x.label, full: x.full, count: x.count, tip: `${x.full}: ${x.count}명` })), unit: '명', axisLabel: '사후 평균 − 사전 평균' })}
      </div>
      <h3 class="grade-sub__title">사전 점수대에 따라</h3>
      ${dashTable(['사전 점수대', '학생 수', '사전 평균', '사후 평균', '평균 변화', '오른 학생'], bands.map((x) => ({ head: x.label, cells: [`${x.n}명`, n2(x.pre), n2(x.post), `<b>${signedNum(x.diff)}</b>`, x.n ? `${x.up}명 (${percentText(x.up / x.n)})` : '–'] })), '사전 점수대별 변화')}
      ${notice('warn', '낮았던 학생이 더 오른 것을 효과라고 하기는 어렵습니다', '처음에 유난히 낮거나 높게 답한 학생은 다시 답하면 평균 쪽으로 돌아오는 경향이 있고(평균으로의 회귀), 5점에 가까운 학생은 오를 자리가 적습니다(천장 효과).')}`,
  });
}

function robustCard(survey, surveys, b) {
  const sets = survey.sets.map((s) => build(survey, surveys, s.id));
  const clear = sets.filter((x) => x.all.lo > 0).length;
  const shaky = sets.filter((x) => x.all.lo > 0 && x.all.v.id !== 'clear');
  const note = shaky.length ? ` 다만 ${shaky.map((x) => `"${x.set.label}"(${x.set.n}명)`).join(', ')}만 보면 검정의 p가 .05 이상이라 근거가 약합니다.` : '';
  const answer = clear === sets.length
    ? `학생을 고르는 ${sets.length}가지 방식 모두에서 전체 평균 변화의 95% 신뢰구간이 0보다 큽니다.${note || ' 전체 평균이 올랐다는 결과는 학생 고르기에 크게 흔들리지 않습니다.'}`
    : `학생을 고르는 ${sets.length}가지 방식 중 ${clear}가지에서 전체 평균 변화의 95% 신뢰구간이 0보다 큽니다. 고르는 방식에 따라 결론이 달라질 수 있습니다.${note}`;
  const names = ['전체 20문항', ...b.factors.map((f) => f.name)];
  const cross = names.map((name, i) => ({
    head: name,
    strong: !i,
    cells: sets.map((x) => {
      const f = [x.all, ...x.factors][i];
      return `<b>${signedNum(f.diff)}</b><span class="dz-sub">${verdictBadge(f.v)}</span>`;
    }),
  }));
  const classes = classCompare(surveys, survey.sets.find((s) => s.id === 'all'));
  const differ = classes.filter((c) => c.test && c.test.p < 0.05);
  return dashCard({
    id: 'sv-robust',
    question: '학생을 다르게 골라도 결과가 같은가?',
    answer,
    note: paperNote('survey', 'robustNote', b, sets, classes),
    body: `${forest({ title: '전체 20문항의 평균 변화: 학생 고르기별', rows: sets.map((x) => ({ label: x.set.label, sub: `${x.set.n}명`, value: x.all.diff, lo: x.all.lo, hi: x.all.hi, clear: x.all.lo > 0 || x.all.hi < 0, strong: x.set.id === b.set.id })), left: '← 사전이 높음', right: '사후가 높음 →' })}
      <h3 class="grade-sub__title">영역별 변화와 판정</h3>
      ${dashTable(['영역', ...sets.map((x) => `${x.set.label} (${x.set.n}명)`)], cross, '학생 고르기별 영역 결과')}
      ${classes.length && classes[0].test ? `<h3 class="grade-sub__title">9반과 10반의 변화 비교</h3>
        ${dashTable(['영역', '9반 평균 변화', '10반 평균 변화', '두 반의 차이 p (맨휘트니)'], classes.map((c, i) => ({ head: i ? c.name : '전체 20문항', strong: !i, cells: [`${signedNum(c.c9.diff)} <span class="dz-sub">${c.c9.n}명</span>`, `${signedNum(c.c10.diff)} <span class="dz-sub">${c.c10.n}명</span>`, pText(c.test?.p)] })), '반별 변화 비교')}
        <p class="meta">${differ.length ? `p가 .05보다 작은 영역: ${differ.map((c) => c.name).join(', ')}. 여러 영역을 비교한 것은 보정하지 않았습니다.` : '두 반의 변화가 다르다고 할 근거는 없습니다. 다만 반마다 학생이 적어 작은 차이는 알아내기 어렵습니다.'}</p>` : ''}
      <p class="meta">사전이나 사후에 20문항을 모두 같은 답으로 고른 학생이 ${survey.flat}명 있습니다(전체 기준). 같은 답이 많으면 신뢰도 α가 높게 나올 수 있습니다. 사전 설문을 두 번 낸 학생은 나중 응답을 썼습니다.</p>`,
  });
}

const LINK_SOURCE = 'r1';
/** 설문과 활동지 결과의 관계: 미리 정한 비교 네 가지만 본다(많이 비교하면 우연히 맞는 것이 생기므로) */
function linkRows(b) {
  if (!b.detail) return [];
  const byCode = new Map(studentSummaries(LINK_SOURCE).map((s) => [s.code, s]));
  const points = (i, x, y) => b.detail.factors[i].rows.flatMap((r) => {
    const s = byCode.get(r.code);
    const [a, c] = [x(r), s ? y(s) : null];
    return a == null || c == null ? [] : [{ x: a, y: c }];
  });
  const critical = Math.max(1, b.factors.findIndex((f) => f.name.includes('비판')) + 1);
  const criticalName = b.detail.factors[critical].name;
  return [
    { label: '사전 설문 평균 × 1차시 증명 점수', ask: '스스로를 높게 평가한 학생이 처음 증명도 잘 썼나?', c: correlation(points(0, (r) => r.pre, (s) => s.before)) },
    { label: '설문 평균 변화 × 증명 향상(3차시 − 1차시)', ask: '설문 점수가 많이 오른 학생이 증명도 많이 올랐나?', c: correlation(points(0, (r) => r.diff, (s) => s.improve)) },
    { label: `${criticalName} 변화 × 증명 향상`, ask: `${criticalName} 자신감이 늘어난 학생이 증명도 많이 올랐나?`, c: correlation(points(critical, (r) => r.diff, (s) => s.improve)) },
    { label: '사후 설문 평균 × 나의 답변 반영 비율', ask: '스스로를 높게 평가한 학생이 최종 증명에 자기 답을 더 많이 썼나?', c: correlation(points(0, (r) => r.post, (s) => s.mine)) },
  ];
}
const linkReading = (c) => (c.rho == null ? `학생 ${LINK_MIN}명부터 계산` : c.lo > 0 ? '함께 높아지는 경향' : c.hi < 0 ? '반대로 가는 경향' : '관계가 있다고 말하기 어려움');
function linkCard(b) {
  if (!b.detail) return '';
  const rows = linkRows(b);
  const ready = rows.filter((r) => r.c.rho != null);
  const found = ready.filter((r) => r.c.lo > 0 || r.c.hi < 0);
  const answer = !ready.length
    ? `아직 계산할 만큼 자료가 없습니다. 같은 명제의 1차시와 3차시를 채점한 학생이 ${LINK_MIN}명이 되면 여기에 결과가 나옵니다.`
    : `${found.length ? `비교 ${ready.length}가지 중 ${found.length}가지에서 관계의 경향이 보입니다: ${found.map((r) => r.label).join(', ')}.` : `계산한 비교 ${ready.length}가지 모두 관계가 있다고 말하기 어렵습니다. 스스로 평가한 설문과 실제 증명 결과는 따로 보아야 합니다.`}${ready.length < rows.length ? ` 나머지 ${rows.length - ready.length}가지는 채점한 학생이 ${LINK_MIN}명이 되면 나옵니다.` : ''}`;
  return dashCard({
    id: 'sv-link',
    question: '설문 응답은 실제 증명 활동과 이어지는가? (탐색)',
    answer,
    note: paperNote('survey', 'linkNote', b, rows),
    body: `${ready.length ? forest({ title: '순위 상관 ρ와 어림한 95% 신뢰구간', rows: ready.map((r) => ({ label: r.label, sub: `${r.c.n}명`, value: r.c.rho, lo: r.c.lo, hi: r.c.hi, clear: r.c.lo > 0 || r.c.hi < 0 })), left: '← 반대로', right: '함께 →', zeroName: '관계 없음' }) : ''}
      ${dashTable(['비교', '묻는 것', '학생 수', '순위 상관 ρ', '읽기'], rows.map((r) => ({ head: r.label, cells: [`<span class="dash-wrap">${escapeHtml(r.ask)}</span>`, `${r.c.n}명`, r.c.rho == null ? '–' : n2(r.c.rho), escapeHtml(linkReading(r.c))] })), '설문과 활동지 결과의 관계')}
      <p class="meta">점수는 채점자 1이 채점을 끝낸 것만 쓰고, 학생마다 1차시와 3차시를 모두 채점한 명제의 평균을 씁니다. 반영 비율은 확인하지 않은 판독도 들어 있습니다. 결과를 본 뒤에 더한 탐색 분석이므로 가설을 세우는 데에만 쓰세요. 채점이 늘면 값이 바뀝니다.</p>`,
  });
}

function terms(b) {
  const { all, set, factors } = b;
  const d = all.d;
  const unsure = factors.find((f) => f.v.id === 'unsure');
  return [
    { name: '평균 (M)', mean: '학생마다 문항 점수의 평균을 낸 뒤, 학생들의 값을 다시 평균 낸 것입니다.', read: '1점(전혀 그렇지 않다)~5점(매우 그렇다)입니다.', here: `전체 평균은 사전 ${n2(all.pre)}, 사후 ${n2(all.post)}입니다.` },
    { name: '표준편차 (SD)', mean: '학생들의 점수가 평균에서 얼마나 흩어져 있는지입니다.', read: '클수록 학생마다 차이가 큽니다.', here: `사전 ${n2(all.preSd)}, 사후 ${n2(all.postSd)}입니다.` },
    { name: '변화 (사후 − 사전)', mean: '학생마다 사후 점수에서 사전 점수를 뺀 값의 평균입니다.', read: '+이면 사후가 높고, −이면 사전이 높습니다.', here: `${signedNum(all.diff)}점입니다.` },
    { name: '95% 신뢰구간', mean: '학생을 다시 뽑는다고 생각할 때 평균 변화가 놓일 만한 범위입니다. 여기서는 학생을 10,000번 다시 뽑아 구했습니다(부트스트랩).', read: '범위 전체가 0보다 크면 올랐다고 볼 근거가 있고, 0을 사이에 두면 오르지 않았을 가능성도 남습니다. 범위가 좁을수록 값이 더 정확합니다.', here: `전체 변화의 구간은 ${range(all)}입니다.${unsure ? ` ${unsure.name}${josa(unsure.name, ['은', '는'])} ${range(unsure)}로 0을 사이에 둡니다.` : ''}` },
    { name: '효과크기 dz', mean: '평균 변화를 "학생마다의 변화가 흩어진 정도"로 나눈 값입니다. 점수 단위와 상관없이 변화의 크기를 비교할 때 씁니다.', read: '대략 0.2 안팎이면 작은 변화, 0.5 안팎이면 중간, 0.8 이상이면 큰 변화라고 부릅니다(코헨의 어림 기준이며 절대적인 선은 아닙니다).', here: `전체 dz는 ${n2(all.dz)}(${effectWord(all.dz)})입니다.` },
    { name: 'p값 (대응표본 t 검정)', mean: '실제로는 변화가 전혀 없다고 가정했을 때, 지금만큼 큰 평균 차이가 우연히 나올 확률입니다. 같은 학생의 사전·사후를 짝지어 계산합니다.', read: '흔히 .05보다 작으면 "통계적으로 유의하다"고 합니다. p는 변화가 큰지, 중요한지, 수업 때문인지를 알려 주지 않습니다.', here: d?.t ? `전체는 t(${d.t.df}) = ${n2(d.t.t)}, p ${d.t.p < 0.001 ? '' : '= '}${pText(d.t.p)}입니다.` : '' },
    { name: '윌콕슨 부호순위 검정', mean: '평균 대신 변화의 순위로 검정합니다. 5점 척도처럼 값이 정규분포라고 보기 어려울 때 t 검정과 함께 확인합니다. 변화가 0인 학생은 빼고 계산합니다.', read: 't 검정과 결론이 같으면 결과가 계산 방법에 덜 흔들린다고 볼 수 있습니다.', here: d?.w ? `전체는 p ${d.w.p < 0.001 ? '' : '= '}${pText(d.w.p)}(변화가 있는 ${d.w.n}명)입니다.` : '' },
    { name: '순위 이연 상관 r', mean: '윌콕슨 검정의 효과크기입니다. 오른 학생들의 순위 합에서 내린 학생들의 순위 합을 빼서 전체로 나눕니다.', read: '+1이면 변한 학생이 모두 올랐고, 0이면 오름과 내림이 비슷하며, −1이면 모두 내렸습니다.', here: d?.w ? `전체 r은 ${n2(d.w.r)}입니다.` : '' },
    { name: '홀름 보정 (보정한 p)', mean: '여러 영역이나 문항을 한꺼번에 검정하면 우연히 .05보다 작은 것이 나오기 쉬워집니다. 홀름 방법은 비교한 수만큼 p를 더 엄격하게 고칩니다.', read: '표의 "p (보정)"이 .05보다 작으면 여러 번 비교한 것을 감안해도 남는 결과입니다. 네 영역끼리, 20문항끼리 따로 보정했습니다.', here: factors.every((f) => f.d) ? factors.map((f) => `${f.name} ${pText(f.d.t?.p)} → ${pText(f.d.pAdj)}`).join(', ') : '' },
    { name: '신뢰도 α (크론바흐 알파)', mean: '한 영역에 묶은 문항들에 학생들이 얼마나 비슷한 방향으로 답했는지(내적 일관성)입니다.', read: '0.7 이상이면 대체로 괜찮다고 보고, 0.9를 넘으면 문항끼리 많이 겹치거나 모두 같은 번호로 답한 학생이 많을 수 있습니다. 문항들이 정말 네 영역으로 나뉜다는 증거는 아닙니다.', here: all.aPre == null ? '' : `전체 α는 사전 ${n2(all.aPre)}, 사후 ${n2(all.aPost)}입니다.` },
    { name: '오름/같음/내림', mean: '영역 평균이 사후에 오른 학생, 같은 학생, 내린 학생의 수입니다.', read: '평균은 올랐어도 내린 학생이 있을 수 있어 함께 봅니다.', here: `전체는 ${all.up}/${all.same}/${all.down}명입니다.` },
    { name: '4·5점 응답 비율', mean: '"그렇다"(4점)나 "매우 그렇다"(5점)로 고른 응답의 비율입니다.', read: '%p(퍼센트포인트)는 두 비율의 뺄셈입니다. 50%에서 60%가 되면 +10%p입니다.', here: d ? `전체는 사전 ${percentText(d.dist.pre.agree)}, 사후 ${percentText(d.dist.post.agree)}입니다.` : '' },
    { name: '천장 효과', mean: '이미 점수가 가장 높은 곳에 가까우면 더 오를 수 없어 변화가 작게 보이는 현상입니다.', read: '사전에 높은 학생이 많으면 평균 변화와 효과크기가 실제보다 작게 나올 수 있습니다.', here: d ? `사전 평균이 4.5점 이상인 학생이 ${percentText(d.ceiling.pre)}, 정확히 5점인 학생이 ${percentText(d.ceiling.preMax)}입니다.` : '' },
    { name: '정규화 향상도 g', mean: '더 오를 수 있었던 점수 가운데 실제로 오른 비율입니다: (사후 평균 − 사전 평균) ÷ (5 − 사전 평균).', read: '0.3이면 남은 여지의 30%가 올랐다는 뜻입니다. 원래 지필 개념검사를 위해 만든 지표라 설문에서는 참고로만 봅니다.', here: d?.gain == null ? '' : `전체 g는 ${n2(d.gain)}입니다.` },
    { name: '평균으로의 회귀', mean: '처음에 유난히 낮거나 높았던 값은 다시 재면 평균에 가까워지기 쉬운 현상입니다.', read: '사전 점수가 낮은 학생만 골라 많이 올랐다고 해석하면 안 되는 까닭입니다.', here: '' },
    { name: '순위 상관 ρ (스피어만)', mean: '두 값의 순위가 함께 오르내리는 정도입니다.', read: '+1에 가까우면 함께 높고, −1에 가까우면 반대로 가며, 0이면 관계가 보이지 않습니다. 상관이 있어도 원인과 결과를 뜻하지 않습니다.', here: '' },
    { name: '분석할 학생 묶음', mean: '결과가 특정 학생에게 흔들리는지 보려고 학생을 다르게 골라 봅니다.', read: '묶음마다 결론이 같으면 더 믿을 만합니다.', here: `지금은 "${set.label}" ${set.n}명입니다.` },
  ];
}

const CAUTION = '비교 집단이 없어 변화가 수업이나 AI 때문이라고 단정할 수 없습니다. 같은 설문에 두 번 답한 영향이나, 배우면서 스스로를 평가하는 기준이 달라지는 것(응답 기준 이동)도 섞일 수 있습니다. 학생이 스스로 평가한 답이며 증명 능력을 잰 것이 아닙니다. 검정과 추가 분석은 결과를 본 뒤에 더한 것이므로 보고서에는 그렇게 밝혀 주세요.';

/** 사전·사후 설문 탭 */
export function surveySection(survey, surveys, setId) {
  if (!survey?.sets?.length) return '<section class="panel"><h2 class="section-title">사전·사후 설문</h2><p class="empty-text">설문 통계가 아직 없습니다.</p></section>';
  const b = build(survey, surveys, setId);
  const jumps = [['sv-factors', '영역별 변화'], ...(b.detail ? [['sv-dist', '응답 분포']] : []), ['sv-items', '문항별'], ...(b.detail ? [['sv-students', '학생별']] : []), ['sv-robust', '결과 확인'], ...(b.detail ? [['sv-link', '활동과의 관계']] : []), ['sv-terms', '용어 설명']];
  return `<div class="dash">
    <div class="dash-toolbar">
      ${choiceChips({ name: 'surveySet', legend: '분석할 학생', value: b.set.id, options: survey.sets.map((s) => ({ id: s.id, label: s.label, sub: `${s.n}명` })) })}
      <div class="actions actions--start"><button type="button" class="button button--ghost button--small" data-action="survey-csv">결과표 CSV 내려받기</button><button type="button" class="button button--ghost button--small" data-jump="sv-terms">용어 설명 보기</button></div>
    </div>
    ${hero(b)}
    ${highlights(b)}
    ${b.detail ? '' : notice('warn', '검정과 추가 분석은 보여 줄 수 없습니다', '학생별 설문 응답을 받지 못했거나, 응답으로 다시 계산한 값이 올려 둔 통계와 다릅니다. 평균·신뢰구간 같은 올려 둔 통계만 보여 줍니다.')}
    ${jumpBar(jumps)}
    ${factorCard(b)}
    ${distributionCard(b)}
    ${itemCard(b)}
    ${studentCard(b)}
    ${robustCard(survey, surveys, b)}
    ${linkCard(b)}
    ${notice('eye', '결과를 읽을 때 주의할 점', CAUTION)}
    ${glossary('sv-terms', '용어 설명: 이 숫자들은 무엇을 뜻하나요? (눌러서 열기·접기)', terms(b))}
  </div>`;
}

/** 한눈에 보기의 설문 칸. 설문 탭과 같은 계산을 쓰므로 자료가 바뀌면 함께 바뀐다 */
export function surveyOverviewCard(survey, surveys, href) {
  const head = `<div class="section-head"><h2 id="ov-survey" class="section-title">사전·사후 설문</h2><a class="button button--ghost button--small" href="${href}">자세히 보기</a></div>`;
  if (!survey?.sets?.length) return `<article class="panel an-card an-card--wide" aria-labelledby="ov-survey">${head}<p class="empty-text">설문 통계가 아직 없습니다.</p></article>`;
  const b = build(survey, surveys, 'all');
  const { all, factors, set } = b;
  return `<article class="panel an-card an-card--wide" aria-labelledby="ov-survey">${head}
    <p class="dash-card__answer">${escapeHtml(`${headlineText(all)} ${factorSentence(factors)}`)}</p>
    ${explainFold(paperNote('survey', 'surveyOverviewNote'), '이 칸 풀어 읽기: 무엇을 보여 주나요?')}
    <div class="ov-survey">
      <div>${bigChange(all)}
        <p class="meta">AI 리터러시 20문항, 사전과 사후를 모두 낸 학생 ${set.n}명. 효과크기 dz ${n2(all.dz)}(${effectWord(all.dz)})${all.d?.t ? `, p ${all.d.t.p < 0.001 ? '' : '= '}${pText(all.d.t.p)}` : ''}${all.d ? `. 4·5점 응답 ${percentText(all.d.dist.pre.agree)} → ${percentText(all.d.dist.post.agree)}` : ''}.</p>
      </div>
      ${forest({ title: '영역별 평균 변화와 95% 신뢰구간', rows: factors.map((f) => ({ label: f.name, value: f.diff, lo: f.lo, hi: f.hi, clear: f.lo > 0 || f.hi < 0 })), left: '← 사전', right: '사후 →' })}
    </div>
    <p class="meta">비교 집단이 없어 이 변화의 원인은 알 수 없습니다. 위의 활동지 조건(반, 점수 출처 등)은 설문 칸에 적용되지 않습니다.</p>
  </article>`;
}

/** 모든 학생 묶음의 영역·문항 결과표(학생별 값은 넣지 않음) */
export function surveyCsv(survey, surveys) {
  const head = ['학생 묶음', '구분', '이름', '학생 수', '사전 평균', '사전 표준편차', '사후 평균', '사후 표준편차', '변화', '95% 구간 아래', '95% 구간 위', '효과크기 dz', 't', '자유도', 'p', 'p 홀름 보정', '윌콕슨 p', '윌콕슨 p 홀름 보정', '순위 이연 상관 r', '4·5점 비율 사전', '4·5점 비율 사후', '4.5점 이상 학생 비율 사전', '4.5점 이상 학생 비율 사후', '정규화 향상도 g', '오름', '같음', '내림', 'α 사전', 'α 사후', '판정'];
  const rows = survey.sets.flatMap((s) => {
    const b = build(survey, surveys, s.id);
    const line = (kind, f) => [s.label, kind, f.name, f.n, f.pre, f.preSd, f.post, f.postSd, f.diff, f.lo, f.hi, f.dz, f.d?.t?.t, f.d?.t?.df, f.d?.t?.p, f.d?.pAdj, f.d?.w?.p, f.d?.wAdj, f.d?.w?.r, f.d?.dist.pre.agree, f.d?.dist.post.agree, f.d?.ceiling.pre, f.d?.ceiling.post, f.d?.gain, f.up, f.same, f.down, f.aPre, f.aPost, f.v.label];
    return [line('전체', b.all), ...b.factors.map((f) => line('영역', f)), ...b.items.map((f) => line('문항', f))];
  });
  return toCsv([head, ...rows.map((r) => r.map((v) => (typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : '') : v ?? '')))]);
}
