// 연구 분석 > 확신·증명법·체크 (2026-12-06 개편)와 "한눈에 보기"의 이 칸.
// 계산은 services/paperAnswerStats.js. 화면과 CSV에는 연구 번호만 쓰고, 저장하거나 보내지 않는다.

import { PAPER_CHECKS, PAPER_METHODS, PAPER_SOURCES, paperProblem } from '../../data/paperStudy.js';
import { ACTUAL_METHOD_OPTIONS } from '../../data/rubric.js';
import { toCsv } from '../../services/paperAnalysis.js';
import {
  actualMatch, checkStats, confidence, confidenceLinks, intendedOf, methodFlow, methodShares, quality, robustness, STAR_LEVELS, studentRows, unitRows,
} from '../../services/paperAnswerStats.js';
import { LINK_MIN, pText } from '../../services/paperSurveyStats.js';
import { notice } from '../../ui/components.js';
import { choiceChips, dashCard, dashTable, explainFold, findings, forest, glossary, jumpBar, percentText, rateBars, signedNum, stackedBars, stageDots, STAGE_KEYS, verdictBadge } from '../../ui/dashboard.js';
import { escapeHtml } from '../../ui/dom.js';
import { statementHtml } from '../../ui/mathText.js';
import { paperNote } from './paperNotes.js';

const n1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–');
const n2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');
const s2 = (v) => (Number.isFinite(v) ? signedNum(v, 2) : '–');
const pc = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : '–');
const share = (k, n) => (n ? `${Math.round((k / n) * 100)}%` : '–');
const of = (k, n) => (n ? `${share(k, n)} (${k}/${n})` : '해당 없음');
const methodName = (id) => PAPER_METHODS.find((m) => m.id === id)?.label ?? id;
const shortMethod = (id) => ({ direct: '직접증명', contrapositive: '대우', contradiction: '귀류법' }[id] ?? id);
const stageName = (n) => STAGE_KEYS.find((s) => s.key === n).label;
const rhoWord = (c) => (c.rho == null ? `학생 ${LINK_MIN}명부터 계산` : c.lo > 0 ? '함께 높아지는 경향' : c.hi < 0 ? '반대로 가는 경향' : '관계가 있다고 말하기 어려움');
const link = (code) => `<a href="#/admin/paper/students/${escapeHtml(code)}">${escapeHtml(code)}</a>`;
const STAR_TONES = STAR_LEVELS.map((l) => ({ label: `별 ${l}개`, mark: String(l), tone: l }));

// ── 위쪽 ──
function toolbar(view) {
  return `<div class="dash-toolbar dash-toolbar--start">
      ${choiceChips({ name: 'prop', legend: '명제', value: String(view.prop), options: [['all', '1~3 모두'], ['1', '명제 1'], ['2', '명제 2'], ['3', '명제 3']].map(([id, label]) => ({ id, label })) })}
      ${choiceChips({ name: 'klass', legend: '반', value: view.klass, options: [['all', '전체'], ['9', '9반'], ['10', '10반']].map(([id, label]) => ({ id, label })) })}
      ${choiceChips({ name: 'source', legend: '점수 출처', value: view.source, options: PAPER_SOURCES.map((x) => ({ id: x.id, label: x.label })) })}
    </div>
    <div class="dash-toolbar">
      <label class="check"><input type="checkbox" name="confirmed"${view.confirmed ? ' checked' : ''}><span>확인한 답만 쓰기 <span class="meta">확신, 체크한 증명 방법, 보완할 점 체크에 적용됩니다. 점수와 실제 증명법은 채점을 끝낸 것만 씁니다.</span></span></label>
      <div class="actions actions--start"><button type="button" class="button button--ghost button--small" data-action="answers-csv">결과표 CSV</button><button type="button" class="button button--ghost button--small" data-action="answers-units-csv">증명별 CSV</button><button type="button" class="button button--ghost button--small" data-jump="ac-terms">용어 설명 보기</button></div>
    </div>
    ${view.prop === 'all' ? '' : `<p class="proposition__statement paper-statement">${statementHtml(paperProblem(view.prop).statement)}</p><p class="meta">이 명제에서 의도한 증명법: ${escapeHtml(methodName(intendedOf(view.prop)))}. 학생은 증명법을 자유롭게 고릅니다.</p>`}`;
}

/** 모든 계산을 한 번에: 화면 카드와 한눈에 보기가 같은 값을 쓴다 */
export function answerData(all, view, usable) {
  const items = all.filter((i) => (view.prop === 'all' || i.prop === view.prop) && (view.klass === 'all' || String(Number(i.class)) === view.klass));
  const units = unitRows(items, view.source, usable);
  const students = studentRows(units);
  const props = view.prop === 'all' ? [1, 2, 3] : [view.prop];
  return {
    items,
    units,
    students,
    props,
    q: quality(items, usable),
    conf: confidence(units, students),
    cl: confidenceLinks(units, students),
    ms: methodShares(units, props),
    flow: methodFlow(units),
    act: actualMatch(units),
    chk: checkStats(units),
  };
}

const bigStars = (v) => `<div class="stage-trio">${STAGE_KEYS.map((s, i) => `${i ? '<span class="stage-trio__arrow" aria-hidden="true">→</span>' : ''}<div class="stage-trio__item"><span class="stage-trio__label"><span class="chart-key chart-key--${s.cls}" aria-hidden="true"></span>${s.key === 1 ? '나의 증명' : s.key === 2 ? 'AI 증명' : '최종 증명'}</span><span class="stage-trio__value">${n2(v[s.key])}</span></div>`).join('')}</div>`;

const headline = (d) => `학생들의 확신(별)은 처음 ${n2(d.conf.all.v[1])}개에서 AI 증명 ${n2(d.conf.all.v[2])}개, 최종 증명 ${n2(d.conf.all.v[3])}개가 됐습니다.`;
const ceilingText = (d) => {
  const [a, b, c] = d.conf.ceiling;
  return a == null ? '' : `별 5개를 칠한 증명이 ${percentText(a)} → ${percentText(b)} → ${percentText(c)}라, 이미 꼭대기에 가까워 확신이 더 오르기 어렵습니다(천장 효과).`;
};

function hero(d) {
  const c13 = d.conf.changes[0];
  const f = d.flow;
  const chips = [
    ['별 5개를 칠한 증명 (최종)', percentText(d.conf.ceiling[2]), `1차시 ${percentText(d.conf.ceiling[0])} · AI 증명 ${percentText(d.conf.ceiling[1])}`],
    ['확신이 오른 증명 (최종 − 1차시)', `${c13.up}개`, `${share(c13.up, c13.n)} · 같음 ${c13.same}, 내림 ${c13.down}개`],
    ['1차시 증명법을 최종에서 바꾼 증명', f.n ? `${f.changed}개` : '–', f.n ? `${share(f.changed, f.n)} · AI의 방법으로 바꾼 것 ${f.toAi}개` : '세 차시 모두 방법을 체크한 증명이 없음'],
    ['"보완할 점을 찾지 못했다"', percentText(d.chk.noneShare), `3차시 답 ${d.chk.n}개 중`],
  ];
  return `<section class="panel dash-hero" aria-labelledby="ac-hero">
    <h2 id="ac-hero" class="dash-hero__title">${escapeHtml(headline(d))}</h2>
    <div class="dash-hero__body"><div class="dash-hero__main"><span class="dash-hero__eyebrow">평균 확신 (별 1~5개) · 나 → AI → 최종</span>${bigStars(d.conf.all.v)}</div>
      <dl class="dash-hero__chips">${chips.map(([k, v, sub]) => `<div><dt>${escapeHtml(k)}</dt><dd><b>${escapeHtml(v)}</b><span>${escapeHtml(sub)}</span></dd></div>`).join('')}</dl>
    </div>
    <p class="dash-hero__why">${escapeHtml(ceilingText(d))} 확신은 학생이 활동지에 칠한 별의 수입니다.</p>
  </section>`;
}

function highlights(d) {
  const c13 = d.conf.changes[0];
  const top = [...d.chk.per].filter((c) => c.id !== 'none').sort((a, b) => b.count - a.count)[0];
  const intendedShare = (n) => {
    const rows = d.ms.filter((m) => m.stages[n].n);
    const total = rows.reduce((s, m) => s + m.stages[n].n, 0);
    const k = rows.reduce((s, m) => s + m.stages[n].counts[m.intended], 0);
    return total ? k / total : null;
  };
  return findings([
    { kicker: '최종에서 별 5개를 칠한 증명', value: percentText(d.conf.ceiling[2]), text: `1차시 ${percentText(d.conf.ceiling[0])}에서 늘었습니다. 꼭대기에 몰려 변화가 작게 보일 수 있습니다.`, tone: 'info' },
    { kicker: 'AI 증명을 본 뒤 확신이 내려간 증명', value: `${c13.down}개`, text: c13.down ? `${c13.n}개 중. 어떤 증명인지 증명별 CSV에서 찾아볼 수 있습니다.` : `${c13.n}개 중 하나도 없습니다. 오른 것은 ${c13.up}개입니다.`, tone: c13.down ? 'weak' : 'info' },
    { kicker: '의도한 증명법을 고른 증명 (최종)', value: percentText(intendedShare(3)), text: `1차시 ${percentText(intendedShare(1))}, AI 증명 ${percentText(intendedShare(2))}. 명제마다 교사가 의도한 증명법 기준입니다.`, tone: 'info' },
    { kicker: '가장 많이 체크한 보완할 점', value: top?.count ? top.label : '–', text: top?.count ? `3차시 답 ${d.chk.n}개 중 ${top.count}개(${share(top.count, d.chk.n)})` : '', tone: 'weak' },
  ]);
}

function qualityBox(q) {
  const percent = q.used ? Math.round((q.confirmed / q.used) * 100) : 0;
  const mark = (rows) => rows.map((r) => `${stageName(r.stage)} ${r.marked}/${r.n}`).join(', ');
  return `<section class="panel dash-coverage" aria-labelledby="ac-cov">
    <h2 id="ac-cov" class="dash-coverage__title">자료 확인 상태: 활동지 ${q.used}개 중 ${q.confirmed}개 확인 (${percent}%)</h2>
    <div class="dash-coverage__bar" role="img" aria-label="활동지 ${q.used}개 중 ${q.confirmed}개 확인"><span style="width:${percent}%"></span></div>
    <p class="meta">별을 칠한 답: ${escapeHtml(mark(q.conf))}. 증명 방법을 체크한 답: ${escapeHtml(mark(q.method))}. 보완할 점을 체크한 답: ${q.checks.marked}/${q.checks.n}. 표시가 없는 답은 계산에서 뺍니다. 별과 체크는 AI가 읽은 값일 수 있으니 보고서에는 위에서 "확인한 답만 쓰기"를 켠 결과를 쓰세요.</p>
  </section>`;
}

// ── 질문 카드 ──
function confidenceCard(d, view) {
  const { conf } = d;
  const [a, b, c] = conf.changes;
  const sentence = (x) => `${x.label}: ${x.cmp ? `평균 ${s2(x.cmp.diff)}(${x.cmp.v.label})` : '비교할 학생 없음'}`;
  const answer = `${sentence(a)}. ${sentence(b)}. ${sentence(c)}. 증명 단위로 보면 최종 확신이 1차시보다 오른 증명 ${a.up}개, 같은 증명 ${a.same}개, 내린 증명 ${a.down}개입니다.`;
  const groups = [{ label: view.prop === 'all' ? '명제 전체' : `명제 ${view.prop}`, d: conf.all }, ...(view.prop === 'all' ? conf.byProp.map((p) => ({ label: `명제 ${p.prop}`, d: p })) : [])];
  const dotRows = groups.map((g, i) => ({ label: g.label, sub: `증명 ${g.d.dist[0].n}개`, values: g.d.v, strong: !i }));
  return dashCard({
    id: 'ac-conf',
    question: '확신은 어떻게 달라졌나?',
    answer,
    note: paperNote('answers', 'confidenceNote', d),
    body: `${stackedBars({ title: '칠한 별의 수 분포(%)', note: '별을 칠하지 않은 증명은 뺍니다. 오른쪽은 평균 별의 수입니다.', levels: STAR_TONES, groups: groups.map((g) => ({ label: g.label, rows: g.d.dist.map((x) => ({ label: STAGE_KEYS[x.stage - 1].short, shares: x.shares, counts: x.counts, value: x.mean == null ? '–' : `${n2(x.mean)}개`, sub: `${x.marked}개` })) })) })}
      ${stageDots({ title: '평균 확신 (별 1~5개)', note: '증명마다 칠한 별의 평균입니다.', rows: dotRows, low: 1, high: 5, unit: '개', digits: 2, deltaUnit: '개' })}
      ${dashTable(['비교', '평균 변화', '판정', '오른 증명', '같음', '내린 증명', 'p (보정)'], conf.changes.map((x, i) => ({ head: x.label, strong: !i, cells: [x.cmp ? `<b>${s2(x.cmp.diff)}</b>` : '–', x.cmp ? verdictBadge(x.cmp.v) : '–', `${x.up}개`, `${x.same}개`, `${x.down}개`, pText(x.cmp?.d.pAdj)] })), '확신의 변화')}
      <p class="meta">변화의 판정은 학생마다 낸 평균 확신을 짝지어 신뢰구간과 검정(홀름 보정)으로 했고, 학생이 10명보다 적으면 보류합니다. ${escapeHtml(ceilingText(d))} 확신과 실제 점수의 관계는 증명 점수 탭의 "학생의 판단은 맞았나?"에서 봅니다.</p>`,
  });
}

function linkCard(d) {
  const { cl } = d;
  const rows = cl.links.filter((l) => l.c.rho != null).map((l) => ({ label: l.label, sub: `${l.ask} · 학생 ${l.c.n}명`, value: l.c.rho, lo: l.c.lo, hi: l.c.hi, clear: l.c.lo > 0 || l.c.hi < 0 }));
  const ready = cl.links.filter((l) => l.c.rho != null);
  const found = ready.filter((l) => l.c.lo > 0 || l.c.hi < 0);
  const answer = !ready.length ? `학생별 상관은 점수와 확신을 모두 갖춘 학생이 ${LINK_MIN}명부터 계산합니다. 아래 표는 증명 단위의 평균입니다.`
    : found.length ? `확신의 변화와 관계가 보이는 것: ${found.map((l) => `${l.label}(ρ ${n2(l.c.rho)})`).join(', ')}.` : `확신의 변화가 점수나 반영 비율과 함께 움직인다는 분명한 근거는 없습니다(비교 ${ready.length}가지).`;
  return dashCard({
    id: 'ac-link',
    question: '확신이 오른 학생은 어떤 학생인가?',
    answer,
    note: paperNote('answers', 'confidenceLinkNote', d),
    body: `${rows.length ? forest({ title: '확신의 변화(최종 − 1차시)와의 순위 상관 ρ (학생별 평균)', note: '선이 0을 지나지 않으면 관계의 방향을 어느 정도 믿을 수 있습니다. 어림한 95% 구간이고 탐색 분석입니다.', rows, digits: 2, left: '← 반대로', right: '함께 →', zeroName: '관계 없음' }) : ''}
      ${dashTable(['비교', '묻는 것', '학생 수', 'ρ', '읽기'], cl.links.map((l) => ({ head: l.label, cells: [`<span class="dash-wrap">${escapeHtml(l.ask)}</span>`, `${l.c.n}명`, n2(l.c.rho), escapeHtml(rhoWord(l.c))] })), '확신의 변화와 관계')}
      ${dashTable(['증명을 나누면', '증명 수', '1차시 확신', '최종 확신', '평균 변화', '확신이 오른 증명'], cl.groups.map((g) => ({ head: g.label, cells: [`${g.n}개`, n2(g.c1), n2(g.c3), `<b>${s2(g.d)}</b>`, g.n ? `${g.up}개 (${share(g.up, g.n)})` : '–'] })), '묶음별 확신의 변화')}
      <p class="meta">1차시와 최종에 모두 별을 칠한 증명만 셉니다. 처음 점수나 반영 비율로 나눈 묶음에서 별 5개로 몰린 정도가 다를 수 있어, 평균 변화 차이는 참고로만 보세요.</p>`,
  });
}

function methodCard(d) {
  const { ms, flow: f } = d;
  const rows = ms.flatMap((m) => METHOD_ROWS.map((id) => ({
    label: `명제 ${m.prop} · ${shortMethod(id)}`,
    sub: id === m.intended ? '의도한 증명법' : '',
    strong: id === m.intended,
    values: Object.fromEntries(STAGES.map((n) => [n, m.stages[n].share[id]])),
  })));
  const intendedRows = ms.map((m) => ({ label: `명제 ${m.prop}`, sub: `의도: ${shortMethod(m.intended)}`, values: Object.fromEntries(STAGES.map((n) => [n, m.stages[n].share[m.intended]])) }));
  const answer = f.n
    ? `세 차시 모두 방법을 하나만 체크한 증명 ${f.n}개 중 ${f.keptAll}개는 세 차시 내내 같은 방법이고, ${f.changed}개(${share(f.changed, f.n)})는 최종에서 1차시와 다른 방법을 체크했습니다. 나와 AI의 방법이 달랐던 ${f.differ}개 중 최종에서 AI의 방법을 따른 것은 ${f.followAi}개, 내 방법을 지킨 것은 ${f.keepMine}개입니다.`
    : '세 차시 모두 증명 방법을 하나만 체크한 증명이 아직 없습니다.';
  const flowRows = [['AI 증명의 방법을 따름', f.followAi, f.differ], ['내 처음 방법을 지킴', f.keepMine, f.differ], [`의도한 방법이 아니던 것 중 최종에서 의도한 방법으로 바꿈`, f.movedToIntended, f.notIntended]];
  return dashCard({
    id: 'ac-method',
    question: '학생들은 어떤 증명법을 골랐고, 바꿨나?',
    answer,
    note: paperNote('answers', 'methodNote', d),
    body: `${stageDots({ title: '증명법을 체크한 비율(%)', note: '증명 방법을 체크한 증명 가운데 그 방법을 체크한 비율입니다. 굵은 줄은 교사가 의도한 증명법입니다. 여러 개 체크한 증명은 방법마다 셉니다.', rows, low: 0, high: 100, unit: '%', digits: 0, deltaUnit: '%p' })}
      ${stageDots({ title: '의도한 증명법을 체크한 비율(%)', rows: intendedRows, low: 0, high: 100, unit: '%', digits: 0, deltaUnit: '%p' })}
      ${f.n ? `${rateBars({ title: '방법을 바꾼 까닭을 가늠하면', note: `세 차시 모두 방법을 하나만 체크한 증명 ${f.n}개 중에서 셉니다.`, series: [{ key: 'v', label: '증명의 비율', tone: 'a' }], rows: flowRows.map(([label, k, n]) => ({ label, values: { v: { k, n } } })) })}
        ${dashTable(['1차시 방법 ＼ 최종 방법', ...METHOD_ROWS.map(shortMethod)], METHOD_ROWS.map((a) => ({ head: shortMethod(a), cells: METHOD_ROWS.map((b) => `${f.matrix[a][b]}개`) })), '1차시 방법에서 최종 방법으로')}` : ''}
      ${dashTable(['', ...STAGES.map(stageName)], ms.flatMap((m) => [{ head: `명제 ${m.prop}: 체크 안 함 / 여러 개 체크`, cells: STAGES.map((n) => `${m.stages[n].none}개 / ${m.stages[n].multi}개`) }]), '체크하지 않았거나 여러 개 체크한 증명')}
      <p class="meta">여기는 학생이 체크한 방법입니다. AI가 보여 준 방법을 따라가는지, 의도한 방법과 같은지를 봅니다. 증명법을 다르게 체크했다고 증명이 틀린 것은 아닙니다. 귀류법과 대우는 학생에게 특히 어렵다고 알려져 있습니다(<a href="https://link.springer.com/10.1007/s40753-021-00152-x">Rabin &amp; Quarfoot, 2021</a>).</p>`,
  });
}
const METHOD_ROWS = PAPER_METHODS.map((m) => m.id);
const STAGES = [1, 2, 3];

function actualCard(d) {
  const { act } = d;
  const hasData = act.pooled.n > 0;
  const answer = hasData
    ? `체크한 증명법이 채점자가 기록한 실제 증명법과 같았던 것은 ${of(act.pooled.k, act.pooled.n)}입니다(차시별: ${act.stages.map((s) => `${STAGE_KEYS[s.stage - 1].short} ${share(s.k, s.n)}`).join(', ')}).`
    : '증명 방법을 하나만 체크했고, 채점자가 실제 증명법을 기록한 증명이 아직 없습니다.';
  const methodTotals = METHOD_ROWS.map((m) => {
    const cells = act.stages.map((s) => s.byMethod.find((x) => x.method === m));
    return { method: m, n: cells.reduce((t, x) => t + x.n, 0), k: cells.reduce((t, x) => t + x.k, 0) };
  });
  const actualCols = ACTUAL_METHOD_OPTIONS.filter((o) => o.id !== 'unclear');
  return dashCard({
    id: 'ac-actual',
    question: '체크한 증명법은 실제로 쓴 증명법과 맞았나?',
    answer,
    note: paperNote('answers', 'actualNote', d),
    body: hasData ? `${rateBars({ title: '체크한 증명법이 실제와 같은 비율', note: '하나만 체크했고 채점자가 "판단 어려움"이 아닌 실제 증명법을 기록한 증명만 셉니다. 점수 출처가 평균이면 채점자 1의 기록입니다.', series: [{ key: 'v', label: '실제와 같음', tone: 'a' }], rows: [{ label: '세 차시 모두', strong: true, values: { v: act.pooled } }, ...act.stages.map((s) => ({ label: stageName(s.stage), values: { v: { n: s.n, k: s.k } } })), ...methodTotals.map((m) => ({ label: `${shortMethod(m.method)} 체크`, sub: '세 차시 합, 그 방법을 체크한 증명 중', values: { v: m } }))] })}
      ${dashTable(['체크한 방법 ＼ 실제 증명법', ...actualCols.map((o) => o.label)], act.confusion.map((r) => ({ head: shortMethod(r.method), cells: r.counts.map((c) => `${c}개`) })), '체크한 증명법과 실제 증명법')}
      ${dashTable(['실제로 쓴 증명법', ...STAGES.map((n) => `${stageName(n)} 평균 점수`)], actualCols.map((o) => ({ head: o.label, cells: act.scoreBy.map((s) => { const r = s.rows.find((x) => x.id === o.id); return r.n ? `${n1(r.mean)} <span class="dz-sub">${r.n}개</span>` : '–'; }) })), '실제 증명법별 점수')}
      <p class="meta">실제 증명법별 점수는 증명 수가 적으면 크게 흔들립니다. 같은 방법 안에서도 점수 차이가 큽니다.</p>` : '',
  });
}

const SIZE_LEVELS = [{ label: '체크 없음', tone: 1 }, { label: '1개', tone: 3 }, { label: '2개', tone: 4 }, { label: '3개 이상', tone: 5 }].map((l) => ({ ...l, mark: '' }));
function checkCard(d) {
  const { chk } = d;
  const top = [...chk.per].filter((c) => c.id !== 'none').sort((a, b) => b.count - a.count)[0];
  const answer = chk.n
    ? `3차시 답 ${chk.n}개 중 "보완할 점을 찾지 못했다"를 고른 답이 ${chk.per.find((c) => c.id === 'none').count}개(${percentText(chk.noneShare)})입니다. 찾은 것 가운데 가장 많은 것은 ${top?.count ? `"${top.label}"(${top.count}개)` : '없습니다'}${chk.realAvg == null ? '' : `이고, 하나라도 찾은 답은 평균 ${n1(chk.realAvg)}개를 체크했습니다`}.`
    : '3차시에 체크한 답이 없습니다.';
  const props = d.props;
  return dashCard({
    id: 'ac-check',
    question: '학생들은 어떤 보완할 점을 체크했나?',
    answer,
    note: paperNote('answers', 'checkNote', d),
    body: chk.n ? `${rateBars({ title: '체크한 비율 (3차시 답 기준)', note: '여러 개를 체크할 수 있어 비율을 더하면 100%가 넘을 수 있습니다.', series: [{ key: 'v', label: '체크한 비율', tone: 'a' }], rows: chk.per.map((c) => ({ label: c.label, sub: c.desc ?? '', values: { v: { k: c.count, n: chk.n } } })) })}
      ${stackedBars({ title: '체크한 개수(%)', note: '"보완할 점을 찾지 못했다"도 한 개로 셉니다. 오른쪽은 "찾지 못했다"를 고른 비율입니다.', levels: SIZE_LEVELS, wide: true, groups: [{ label: '3차시 답', rows: [{ label: '전체', shares: chk.sizes.map((k) => k / chk.n), counts: chk.sizes, value: percentText(chk.noneShare), sub: '찾지 못함' }, ...(props.length > 1 ? chk.sizesByProp.filter((p) => p.n).map((p) => ({ label: `명제 ${p.prop}`, shares: p.sizes.map((k) => k / p.n), counts: p.sizes, value: percentText(p.none / p.n), sub: '찾지 못함' })) : [])] }] })}
      ${dashTable(['보완할 점', ...props.map((p) => `명제 ${p}`)], chk.per.map((c) => ({ head: c.label, cells: c.byProp.filter((x) => props.includes(x.prop)).map((x) => `${x.count}개 <span class="dz-sub">${share(x.count, x.n)}</span>`) })), '명제별 체크')}
      ${dashTable(['', '답 수', '3차시 확신', '1차시 점수', '나의 답변 비율', '점수 향상'], chk.profiles.map((p) => ({ head: p.label, cells: [`${p.n}개`, n2(p.conf), n1(p.first), pc(p.pct), n1(p.improve)] })), '체크 여부에 따른 모습')}
      ${chk.pairs.length ? `<h3 class="grade-sub__title">함께 체크한 보완할 점</h3>
        ${dashTable(['함께 체크한 두 항목', '답 수'], chk.pairs.map((p) => ({ head: p.ids.map((id) => PAPER_CHECKS.find((c) => c.id === id)?.label ?? id).join(' + '), cells: [`${p.count}개`] })), '함께 체크한 보완할 점')}` : ''}
      <p class="meta">체크가 실제 채점과 얼마나 맞았는지는 "반영 비율과 자기 진단" 탭에서 봅니다. "찾지 못했다"를 고른 답에는 정말 부족한 점이 없는 증명도, 부족한 점을 알아채지 못한 증명도 있습니다.</p>` : '',
  });
}

function studentsCard(d) {
  const list = [...d.students].sort((a, b) => (b.d13 ?? -9) - (a.d13 ?? -9) || a.code.localeCompare(b.code));
  return dashCard({
    id: 'ac-students',
    question: '학생 한 명씩 보면?',
    answer: `학생 ${list.length}명입니다. 확신이 많이 오른 순서입니다.`,
    note: paperNote('answers', 'studentsNote', d),
    body: `<details class="disclosure"><summary>학생별 표 (${list.length}명)</summary>
      ${dashTable(['연구 번호', '반', '1차시 확신', 'AI 확신', '최종 확신', '확신 변화', '증명 수'], list.map((s) => ({ head: s.code, cells: [`${s.klass}반`, n2(s.v[1]), n2(s.v[2]), n2(s.v[3]), s.d13 == null ? '–' : `<a href="#/admin/paper/students/${escapeHtml(s.code)}">${s2(s.d13)}</a>`, `${s.n}개`] })), '학생별 확신')}
      <p class="meta">변화 값을 누르면 그 학생의 결과 화면으로 갑니다. 별을 칠하지 않은 차시는 평균에서 뺍니다.</p></details>`,
  });
}

function robustCard(all, view) {
  const rows = robustness(all.filter((i) => view.prop === 'all' || i.prop === view.prop), view.source);
  const [a, b] = rows;
  const answer = `확인한 답만 쓰면 별 5개를 칠한 최종 증명은 ${percentText(b.five[2])}, 모두 쓰면 ${percentText(a.five[2])}입니다. "보완할 점을 찾지 못했다"는 ${percentText(b.none)} 대 ${percentText(a.none)}입니다.`;
  return dashCard({
    id: 'ac-robust',
    question: '확인한 답만 써도 같은 결과인가?',
    answer,
    note: paperNote('answers', 'answerRobustNote', rows),
    body: `${dashTable(['학생 고르기', '증명 수', '별 5개(1차시)', '별 5개(최종)', '확신이 오른 증명', '방법을 바꾼 증명', '"찾지 못했다"'], rows.map((r) => ({ head: r.label, cells: [`${r.units.length}개`, percentText(r.five[0]), percentText(r.five[2]), r.confN ? share(r.up, r.confN) : '–', r.flowN ? percentText(r.changed) : '–', percentText(r.none)] })), '학생 고르기별 결과')}
      <p class="meta">위의 반 조건은 이 표에 적용되지 않습니다(명제 조건만 따름). 확인한 답이 적으면 비율이 크게 흔들립니다.</p>`,
  });
}

function terms(d) {
  const c = d.conf.changes[0];
  return [
    { name: '확신 (별)', mean: '활동지에서 학생이 증명에 대한 확신을 별 1~5개 가운데 칠한 값입니다. 2차시는 옮겨 적은 AI 증명에 대한 확신입니다.', read: '높을수록 확신이 큽니다. 확신이 맞다는 뜻은 아닙니다.', here: `평균은 1차시 ${n2(d.conf.all.v[1])}, AI 증명 ${n2(d.conf.all.v[2])}, 최종 ${n2(d.conf.all.v[3])}개입니다.` },
    { name: '천장 효과', mean: '이미 가장 높은 곳에 몰려 있어 더 오를 수 없어 변화가 작게 보이는 현상입니다.', read: '별 5개를 칠한 증명이 많으면 확신의 변화와 효과가 실제보다 작게 나올 수 있습니다.', here: ceilingText(d) },
    { name: '오른·같은·내린 증명', mean: '한 증명에서 두 차시의 별 수를 비교해 센 것입니다.', read: '평균이 조금 올라도 어떤 증명에서는 내려갔을 수 있어 함께 봅니다.', here: `최종 − 1차시: 오름 ${c.up}, 같음 ${c.same}, 내림 ${c.down}개입니다.` },
    { name: '판정과 홀름 보정', mean: '학생마다 평균 확신을 짝지어 95% 신뢰구간과 두 검정(t, 윌콕슨)으로 보고, 비교 세 가지를 홀름 방법으로 보정합니다. 학생이 10명보다 적으면 보류합니다.', read: '"분명한 상승"은 우연으로 보기 어렵다는 뜻이지, 큰 변화라거나 AI 때문이라는 뜻이 아닙니다.', here: c.cmp ? `최종 − 1차시의 판정은 "${c.cmp.v.label}"입니다.` : '' },
    { name: '의도한 증명법', mean: '연구 명제를 만들 때 교사가 생각한 증명법입니다(명제 1 직접증명, 명제 2 대우, 명제 3 귀류법). 학생은 방법을 자유롭게 고릅니다.', read: '의도한 방법을 고른 비율은 학생의 선택을 가늠하는 기준일 뿐, 맞고 틀림이 아닙니다.', here: '' },
    { name: '체크한 증명법과 실제 증명법', mean: '체크한 증명법은 학생이 활동지에 표시한 것이고, 실제 증명법은 채점자가 증명을 읽고 기록한 것입니다.', read: '둘이 다르면 학생이 방법을 잘못 알아봤거나(예: 수를 넣어 본 것을 직접증명이라고 함) 증명이 방법대로 쓰이지 않았다는 뜻일 수 있습니다.', here: d.act.pooled.n ? `같은 비율은 ${of(d.act.pooled.k, d.act.pooled.n)}입니다.` : '' },
    { name: '"보완할 점을 찾지 못했다"', mean: '3차시에서 학생이 내 증명에서 보완할 점이 없다고 고른 답입니다.', read: '정말 잘 쓴 증명일 수도, 부족한 점을 알아채지 못한 것일 수도 있어 채점과 견주어 봅니다("반영 비율과 자기 진단" 탭).', here: `3차시 답의 ${percentText(d.chk.noneShare)}입니다.` },
    { name: '순위 상관 ρ (스피어만)', mean: '두 값의 순위가 함께 오르내리는 정도를 학생마다 평균을 낸 값으로 계산합니다. 학생이 10명 이상일 때만 냅니다.', read: '+1에 가까우면 함께 높고, −1에 가까우면 반대로 가며, 0이면 관계가 보이지 않습니다. 상관은 원인을 뜻하지 않습니다.', here: '' },
  ];
}

const CAUTION = '확신, 체크한 증명법, 보완할 점 체크는 학생이 직접 표시한 값이고, 색칠이 애매한 표시는 AI가 읽은 값일 수 있습니다. 별이 5개에 몰려 있어 확신의 변화와 관계는 작게 나타날 수 있고, 상관과 집단 차이는 원인을 뜻하지 않습니다. 여러 비교를 보정하지 않은 탐색 분석이므로 보고서에는 그렇게 밝혀 주세요. 확인과 채점이 늘면 값이 바뀝니다.';

/** 확신·증명법·체크 탭 */
export function answerSection(all, view, usable) {
  const d = answerData(all, view, usable);
  const title = `<h2 id="pa-answers" class="visually-hidden">확신·증명법·체크${view.prop === 'all' ? '' : `, 명제 ${view.prop}`}</h2>`;
  if (!d.units.length) return `<div class="dash">${title}${toolbar(view)}${notice('eye', '조건에 맞는 답이 없습니다', '반이나 명제 조건을 바꿔 보세요.')}</div>`;
  return `<div class="dash">${title}
    ${toolbar(view)}
    ${hero(d)}
    ${d.students.length < 20 ? notice('warn', `학생 ${d.students.length}명의 결과입니다`, '학생이 적어 전체 학생의 경향으로 볼 수 없습니다. 상관은 학생 10명부터 계산합니다.') : ''}
    ${highlights(d)}
    ${qualityBox(d.q)}
    ${jumpBar([['ac-conf', '확신의 변화'], ['ac-link', '확신이 오른 학생'], ['ac-method', '증명법'], ['ac-actual', '실제 증명법'], ['ac-check', '보완할 점 체크'], ['ac-students', '학생별'], ['ac-robust', '결과 확인'], ['ac-terms', '용어 설명']])}
    ${confidenceCard(d, view)}
    ${linkCard(d)}
    ${methodCard(d)}
    ${actualCard(d)}
    ${checkCard(d)}
    ${studentsCard(d)}
    ${robustCard(all, view)}
    ${notice('eye', '결과를 읽을 때 주의할 점', CAUTION)}
    ${glossary('ac-terms', '용어 설명: 이 숫자들은 무엇을 뜻하나요? (눌러서 열기·접기)', terms(d))}
  </div>`;
}

/** 한눈에 보기의 이 칸. 이 탭과 같은 계산을 쓴다(반·점수 출처·확인한 답만 조건을 따름) */
export function answerOverviewCard(all, view, usable, href) {
  const head = `<div class="section-head"><h2 id="ov-answers" class="section-title">확신·증명법·체크</h2><a class="button button--ghost button--small" href="${href}">자세히 보기</a></div>`;
  const d = answerData(all, { ...view, prop: 'all' }, usable);
  if (!d.units.length) return `<article class="panel an-card an-card--wide" aria-labelledby="ov-answers">${head}<p class="empty-text">조건에 맞는 답이 없습니다.</p></article>`;
  const f = d.flow;
  const c13 = d.conf.changes[0];
  const bits = [
    headline(d),
    ceilingText(d),
    f.n ? `세 차시 모두 방법을 하나만 체크한 증명 ${f.n}개 중 ${share(f.changed, f.n)}가 최종에서 방법을 바꿨고, AI의 방법을 따른 것은 ${f.toAi}개입니다.` : '',
    d.chk.n ? `보완할 점은 "찾지 못했다"가 ${percentText(d.chk.noneShare)}입니다.` : '',
  ].filter(Boolean).join(' ');
  return `<article class="panel an-card an-card--wide" aria-labelledby="ov-answers">${head}
    <p class="dash-card__answer">${escapeHtml(bits)}</p>
    ${explainFold(paperNote('answers', 'answerOverviewNote'), '이 칸 풀어 읽기: 무엇을 보여 주나요?')}
    <div class="ov-survey ov-score">
      <div class="dash-hero__main"><span class="dash-hero__eyebrow">평균 확신 (별 1~5개) · 나 → AI → 최종</span>${bigStars(d.conf.all.v)}
        <p class="meta">확신이 오른 증명 ${c13.up}개, 같은 증명 ${c13.same}개, 내린 증명 ${c13.down}개(최종 − 1차시).</p></div>
      ${stackedBars({ title: '칠한 별의 수 분포(%)', levels: STAR_TONES, groups: [{ label: '명제 전체', rows: d.conf.all.dist.map((x) => ({ label: STAGE_KEYS[x.stage - 1].short, shares: x.shares, counts: x.counts, value: x.mean == null ? '–' : `${n2(x.mean)}개`, sub: `${x.marked}개` })) }] })}
    </div>
  </article>`;
}

const csvValue = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : '') : v ?? '');
/** 결과표: 묶은 값만 */
export function answerCsv(all, view, usable) {
  const d = answerData(all, view, usable);
  const head = ['구분', '이름', '차시', '증명 수', '값 1', '값 2', '값 3', '값 4', '값 5', '설명'];
  const rows = [
    ...[{ label: '명제 전체', d: d.conf.all }, ...d.conf.byProp.map((p) => ({ label: `명제 ${p.prop}`, d: p }))].flatMap((g) => g.d.dist.map((x) => ['별 분포', g.label, STAGE_KEYS[x.stage - 1].label, x.marked, ...x.counts, '값 1~5: 별 1~5개를 칠한 증명 수'])),
    ...d.conf.changes.map((c) => ['확신의 변화', c.label, '', c.n, c.up, c.same, c.down, c.cmp?.diff, c.cmp?.d.pAdj, '값 1~5: 오른 증명, 같음, 내림, 학생별 평균 변화, 보정한 p']),
    ...d.ms.flatMap((m) => STAGES.map((n) => ['체크한 증명법', `명제 ${m.prop} (의도: ${methodName(m.intended)})`, stageName(n), m.stages[n].n, ...METHOD_ROWS.map((id) => m.stages[n].counts[id]), m.stages[n].none, '값 1~4: 직접증명, 대우, 귀류법을 체크한 증명 수, 체크 안 함'])),
    ...d.chk.per.map((c) => ['보완할 점 체크', c.label, '3차시', d.chk.n, c.count, '', '', '', '', '값 1: 체크한 증명 수']),
  ];
  return toCsv([head, ...rows.map((r) => head.map((_, i) => csvValue(r[i])))]);
}
/** 증명별: 연구 번호만 */
export function answerUnitsCsv(all, view, usable) {
  const d = answerData(all, view, usable);
  const label = (list, id) => list.find((x) => x.id === id)?.label ?? '';
  const head = ['연구 번호', '반', '명제', '1차시 확신', 'AI 확신', '최종 확신', '1차시 방법', 'AI 방법', '최종 방법', '1차시 실제 증명법', 'AI 실제 증명법', '최종 실제 증명법', '보완할 점 체크(3차시)', '나의 답변 비율(%)', '1차시 점수', 'AI 점수', '최종 점수'];
  const rows = [...d.units].sort((a, b) => a.code.localeCompare(b.code) || a.prop - b.prop).map((u) => [u.code, u.klass, u.prop,
    ...STAGES.map((n) => u.s[n]?.conf),
    ...STAGES.map((n) => (u.s[n]?.methods ?? []).map(methodName).join('; ')),
    ...STAGES.map((n) => label(ACTUAL_METHOD_OPTIONS, u.s[n]?.actual)),
    (u.s[3]?.checks ?? []).map((id) => PAPER_CHECKS.find((c) => c.id === id)?.label ?? id).join('; '),
    u.s[3]?.mine == null ? '' : u.s[3].mine * 10,
    ...STAGES.map((n) => u.s[n]?.total)]);
  return toCsv([head, ...rows.map((r) => r.map(csvValue))]);
}
