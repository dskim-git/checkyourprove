// 연구 분석 > 반영 비율과 자기 진단 (2026-12-06 개편)과 "한눈에 보기"의 이 칸.
// 계산은 services/paperReflectStats.js. 반영 비율·보완할 점 체크·AI 대화 태그와 메모, 채점 점수를 함께 본다.
// 화면과 CSV에는 연구 번호만 쓰고, 저장하거나 보내지 않는다. 대화 태그와 메모는 선생님이 확인한 것만 센다.

import { PAPER_SOURCES, paperProblem } from '../../data/paperStudy.js';
import { toCsv } from '../../services/paperAnalysis.js';
import {
  chatAnalysis, CHAT_TAGS, diagnosis, effects, match, OUTCOMES, aiFlaws as aiFlawStats, ratioOverview, RATIO_TYPES, reflectRows, robustness, studentRows,
} from '../../services/paperReflectStats.js';
import { LINK_MIN, pText } from '../../services/paperSurveyStats.js';
import { paperChats } from '../../state/paperStore.js';
import { columns, scatter } from '../../ui/charts.js';
import { notice } from '../../ui/components.js';
import { choiceChips, dashCard, dashTable, explainFold, findings, foldTable, forest, glossary, jumpBar, rateBars, signedNum, stackedBars, stageDots } from '../../ui/dashboard.js';
import { escapeHtml } from '../../ui/dom.js';
import { statementHtml } from '../../ui/mathText.js';
import { paperNote } from './paperNotes.js';

const n1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–');
const n2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');
const s1 = (v) => (Number.isFinite(v) ? signedNum(v, 1) : '–');
const pct = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : '–');
const share = (k, n) => (n ? `${Math.round((k / n) * 100)}%` : '–');
const of = (k, n) => (n ? `${share(k, n)} (${k}/${n})` : '해당 없음');
const tagName = (id) => CHAT_TAGS.find((t) => t.id === id)?.label ?? id;
const TYPE_LEVELS = RATIO_TYPES.map((t) => ({ label: `${t.label} (${t.range})`, mark: '', tone: t.tone }));
const link = (code) => `<a href="#/admin/paper/${escapeHtml(code)}">${escapeHtml(code)}</a>`;
const chatLink = (code) => `<a href="#/admin/paper/chats/${escapeHtml(code)}">${escapeHtml(code)}</a>`;

const rhoWord = (c) => (c.rho == null ? `학생 ${LINK_MIN}명부터 계산` : c.lo > 0 ? '함께 높아지는 경향' : c.hi < 0 ? '반대로 가는 경향' : '관계가 있다고 말하기 어려움');
const rhoRows = (links) => links.filter((l) => l.c.rho != null).map((l) => ({ label: l.label, sub: `${l.ask} · 학생 ${l.c.n}명`, value: l.c.rho, lo: l.c.lo, hi: l.c.hi, clear: l.c.lo > 0 || l.c.hi < 0 }));

// ── 위쪽 ──
function toolbar(view) {
  return `<div class="dash-toolbar dash-toolbar--start">
      ${choiceChips({ name: 'prop', legend: '명제', value: String(view.prop), options: [['all', '1~3 모두'], ['1', '명제 1'], ['2', '명제 2'], ['3', '명제 3']].map(([id, label]) => ({ id, label })) })}
      ${choiceChips({ name: 'klass', legend: '반', value: view.klass, options: [['all', '전체'], ['9', '9반'], ['10', '10반']].map(([id, label]) => ({ id, label })) })}
      ${choiceChips({ name: 'source', legend: '점수 출처', value: view.source, options: PAPER_SOURCES.map((x) => ({ id: x.id, label: x.label })) })}
    </div>
    <div class="dash-toolbar">
      <label class="check"><input type="checkbox" name="confirmed"${view.confirmed ? ' checked' : ''}><span>확인한 답만 쓰기 <span class="meta">반영 비율, 보완할 점 체크, AI 증명에서 보완할 점, 증명 글에 적용됩니다. 점수는 늘 채점을 끝낸 것만 씁니다.</span></span></label>
      <div class="actions actions--start"><button type="button" class="button button--ghost button--small" data-action="reflect-csv">결과표 CSV</button><button type="button" class="button button--ghost button--small" data-action="reflect-students-csv">학생별 CSV</button><button type="button" class="button button--ghost button--small" data-jump="rf-terms">용어 설명 보기</button></div>
    </div>
    ${view.prop === 'all' ? '' : `<p class="proposition__statement paper-statement">${statementHtml(paperProblem(view.prop).statement)}</p>`}`;
}

/** 모든 계산을 한 번에: 화면 카드와 한눈에 보기가 같은 값을 쓴다 */
export function reflectData(allItems, view, usable) {
  const items = allItems.filter((i) => (view.prop === 'all' || i.prop === view.prop) && (view.klass === 'all' || String(Number(i.class)) === view.klass));
  const rows = reflectRows(items, view.source, usable);
  const students = studentRows(rows);
  const props = view.prop === 'all' ? [1, 2, 3] : [view.prop];
  const chats = paperChats().filter((c) => view.klass === 'all' || String(Number(c.class)) === view.klass);
  return {
    items,
    rows,
    students,
    over: ratioOverview(items, rows, students),
    ef: effects(rows, students),
    mt: match(rows, students),
    dg: diagnosis(items, view.source, usable),
    ai: aiFlawStats(items, view.source, usable),
    ch: chatAnalysis(chats, rows, students, items, props),
  };
}

const meter = (mean) => `<div class="ratio-meter" role="img" aria-label="나의 답변 ${Math.round(mean)}%, AI의 답변 ${100 - Math.round(mean)}%"><span class="ratio-meter__mine" style="flex-grow:${Math.max(mean, 4)}">나 ${Math.round(mean)}%</span><span class="ratio-meter__ai" style="flex-grow:${Math.max(100 - mean, 4)}">AI ${100 - Math.round(mean)}%</span></div>`;

function whereLine(o) {
  const parts = [`나 70% 이상 ${share(o.all.counts[2], o.all.n)}`, `반반(35~65%) ${share(o.all.counts[1], o.all.n)}`, `나 30% 이하 ${share(o.all.counts[0], o.all.n)}`];
  return parts.join(', ');
}
const headline = (o) => `학생들은 최종 증명에서 자기 답을 평균 ${Math.round(o.mean)}% 반영했다고 표시했습니다.`;
const polar = (o) => (o.extremes == null ? '' : `답의 ${Math.round(o.extremes * 100)}%가 나 90% 이상이거나 10% 이하로 한쪽에 몰렸고, 반반에 가까운 답은 ${Math.round(o.middle * 100)}%입니다.`);

function hero(d) {
  const { over: o, ef } = d;
  const c = ef.links[0].c;
  const chips = [
    ['반영 비율을 표시한 증명', `${o.marked}개`, `학생 ${d.students.length}명 · 확인한 것 ${o.confirmed}개`],
    ['내 답을 많이 씀 (나 70% 이상)', `${o.all.counts[2]}개`, share(o.all.counts[2], o.all.n)],
    ['AI 답을 많이 씀 (나 30% 이하)', `${o.all.counts[0]}개`, share(o.all.counts[0], o.all.n)],
    ['반영 비율 × 점수 향상', c.rho == null ? '–' : n2(c.rho), c.rho == null ? `학생 ${LINK_MIN}명부터 계산(지금 ${c.n}명)` : `순위 상관 ρ, 학생 ${c.n}명`],
  ];
  return `<section class="panel dash-hero" aria-labelledby="rf-hero">
    <h2 id="rf-hero" class="dash-hero__title">${escapeHtml(headline(o))}</h2>
    <div class="dash-hero__body"><div class="dash-hero__main"><span class="dash-hero__eyebrow">나의 답변 비율의 평균 (학생별로 평균을 낸 뒤 평균)</span>${meter(o.mean)}
        <span class="dash-hero__eyebrow">${escapeHtml(whereLine(o))}</span></div>
      <dl class="dash-hero__chips">${chips.map(([k, v, sub]) => `<div><dt>${escapeHtml(k)}</dt><dd><b>${escapeHtml(v)}</b><span>${escapeHtml(sub)}</span></dd></div>`).join('')}</dl>
    </div>
    <p class="dash-hero__why">${escapeHtml(polar(o))} 반영 비율은 학생이 활동지에 직접 표시한 값입니다.</p>
  </section>`;
}

function highlights(d) {
  const { over: o, dg, mt } = d;
  const list = [
    { kicker: '내 답을 70% 이상 쓴 증명', value: share(o.all.counts[2], o.all.n), text: `${o.all.n}개 중 ${o.all.counts[2]}개`, tone: 'info' },
    { kicker: 'AI 답을 70% 이상 쓴 증명', value: share(o.all.counts[0], o.all.n), text: `${o.all.n}개 중 ${o.all.counts[0]}개(나 30% 이하)`, tone: 'weak' },
    dg.n
      ? { kicker: '"보완할 점을 찾지 못했다"를 고른 답', value: share(dg.none.n, dg.n), text: dg.none.n ? `이 중 1차시 채점에서 부족한 기준이 있던 것 ${dg.none.blind}개(${share(dg.none.blind, dg.none.n)})` : '모두 하나 이상 체크했습니다.', tone: dg.none.blind ? 'weak' : 'up' }
      : { kicker: '"보완할 점을 찾지 못했다"를 고른 답', value: '–', text: '1차시를 채점하고 체크한 답이 생기면 나옵니다.', tone: 'info' },
    mt.link.rho == null
      ? { kicker: '표시한 비율과 실제 글의 일치', value: '–', text: `증명 글을 모두 읽은 학생이 ${LINK_MIN}명이 되면 나옵니다(지금 ${mt.link.n}명).`, tone: 'info' }
      : { kicker: '표시한 비율과 실제 글의 일치', value: `ρ ${n2(mt.link.rho)}`, text: `반영 비율이 높을수록 최종 증명이 내 처음 증명을 닮은 정도(학생 ${mt.link.n}명)`, tone: mt.link.lo > 0 ? 'up' : 'info' },
  ];
  return findings(list);
}

function qualityBox(o) {
  const percent = o.marked ? Math.round((o.confirmed / o.marked) * 100) : 0;
  return `<section class="panel dash-coverage" aria-labelledby="rf-cov">
    <h2 id="rf-cov" class="dash-coverage__title">자료 확인 상태: 반영 비율을 읽은 답 ${o.marked}개 중 ${o.confirmed}개 확인 (${percent}%)</h2>
    <div class="dash-coverage__bar" role="img" aria-label="반영 비율을 읽은 답 ${o.marked}개 중 ${o.confirmed}개 확인"><span style="width:${percent}%"></span></div>
    <p class="meta">3차시 답 ${o.asked}개 중 반영 비율을 알 수 없는 답이 ${o.unmarked}개 있고 계산에서 뺍니다. 색칠·빗금처럼 애매한 표시는 확인하면 값이 바뀔 수 있으니, 보고서에는 위에서 "확인한 답만 쓰기"를 켠 결과를 쓰세요.</p>
  </section>`;
}

// ── 질문 카드 ──
function ratioCard(d, view) {
  const o = d.over;
  const rows = [o.all, ...(view.prop === 'all' ? o.byProp : []), ...(view.klass === 'all' ? o.byClass : [])].filter((r, i) => i === 0 || r.n);
  const answer = `${polar(o)} 학생별 평균은 ${Math.round(o.mean)}%이고, 전체 증명 ${o.all.n}개는 나 70% 이상 ${o.all.counts[2]}개, 반반 ${o.all.counts[1]}개, 나 30% 이하 ${o.all.counts[0]}개입니다.`;
  const styleRows = o.styles.map((s) => ({ head: s.label, cells: [`${s.count}개`, share(s.count, o.asked)] }));
  return dashCard({
    id: 'rf-ratio',
    question: '학생들은 AI의 답을 얼마나 반영했나?',
    answer,
    note: paperNote('reflect', 'ratioNote', d),
    body: `${o.marked ? `${columns({ title: '나의 답변 비율 분포', note: `증명 ${o.marked}개입니다. 반 칸(5%)은 바로 아래 10% 칸에 넣었습니다(예: 75%는 70%).`, bins: o.bins.map((count, k) => ({ label: String(k * 10), full: `${k * 10}%`, count, tip: `나의 답변 ${k * 10}%: ${count}개` })), axisLabel: '나의 답변 비율 (%)' })}
      ${stackedBars({ title: '반영 비율 유형별 비율(%)', note: '왼쪽 오른쪽 끝에 몰리는지 보려고 세 유형으로 나눴습니다. 오른쪽 숫자는 나의 답변 비율의 평균(학생별 평균을 낸 뒤 평균)입니다.', levels: TYPE_LEVELS, wide: true, groups: [{ label: '반영 비율 유형', rows: rows.map((r) => ({ label: r.label, shares: r.shares, counts: r.counts, value: r.mean == null ? '–' : `${Math.round(r.mean)}%`, sub: `${r.n}개` })) }] })}` : '<p class="empty-text">반영 비율을 읽은 답이 없습니다.</p>'}
      ${foldTable('반영 비율을 나타낸 방식', dashTable(['방식', '답 수', '비율'], styleRows, '반영 비율을 나타낸 방식'))}`,
  });
}

function effectCard(d) {
  const { ef } = d;
  const [low, , high] = ef.groups;
  const link = ef.links[0].c;
  const rows = ef.groups.map((g) => ({ label: g.label, sub: `${g.range} · 증명 ${g.graded}개`, values: g.v })).filter((r, i) => ef.groups[i].graded);
  const bound = ef.points.length ? Math.max(2, Math.ceil(Math.max(...ef.points.map((p) => Math.abs(p.y))) / 2) * 2) : 2;
  const gradedAny = ef.groups.some((g) => g.graded);
  const answer = !gradedAny ? '반영 비율과 세 차시 점수를 모두 갖춘 증명이 아직 없습니다.'
    : `${high.graded && low.graded ? `점수 향상은 내 답을 많이 쓴 증명 ${s1(high.improve)}, AI 답을 많이 쓴 증명 ${s1(low.improve)}입니다. ` : ''}${link.rho == null ? `학생별 상관은 학생 ${LINK_MIN}명부터 계산합니다(지금 ${link.n}명).` : `학생별로 보면 반영 비율과 향상의 순위 상관은 ρ ${n2(link.rho)}로, ${rhoWord(link)}입니다.`}`;
  const forestRows = rhoRows(ef.links);
  return dashCard({
    id: 'rf-effect',
    question: '내 답을 많이 쓴 학생은 점수가 달랐나?',
    answer,
    note: paperNote('reflect', 'effectNote', d),
    body: `${gradedAny ? `${stageDots({ title: '반영 비율 유형별 평균 점수', note: '증명(학생 × 명제) 단위로 세 차시를 모두 채점한 것만 평균했습니다. 한 학생의 명제가 다른 유형에 들 수 있습니다.', rows, high: 10 })}` : ''}
      ${forestRows.length ? forest({ title: '반영 비율과 점수의 순위 상관 ρ (학생별 평균)', note: '선이 0을 지나지 않으면 관계의 방향을 어느 정도 믿을 수 있습니다. 어림한 95% 구간이며, 보고 난 뒤에 고른 탐색 분석입니다.', rows: forestRows, digits: 2, left: '← 반대로', right: '함께 →', zeroName: '관계 없음' }) : ''}
      ${dashTable(['비교', '묻는 것', '학생 수', 'ρ', '읽기'], ef.links.map((l) => ({ head: l.label, cells: [`<span class="dash-wrap">${escapeHtml(l.ask)}</span>`, `${l.c.n}명`, n2(l.c.rho), escapeHtml(rhoWord(l.c))] })), '반영 비율과 점수의 관계')}
      ${ef.points.length ? scatter({ title: '나의 반영 비율과 점수 향상', note: '점 하나가 학생 한 명의 명제 하나입니다. 오른쪽일수록 나의 답변을 많이 반영했다고 표시했고, 위일수록 점수가 많이 올랐습니다.', points: ef.points, x: [0, 10], y: [-bound, bound], xLabel: '나의 답변 (칸, 한 칸 10%)', yLabel: '향상 (최종 − 1차시)' }) : ''}
      ${notice('warn', '반영 비율이 점수를 바꿨다고 말하기는 어렵습니다', '처음에 잘 쓴 학생은 AI의 답이 덜 필요했을 수 있고(마지막 두 줄의 "처음 점수를 같게 보고" 값으로 가늠), 반영 비율은 학생이 스스로 표시한 값이며 상관은 원인을 뜻하지 않습니다.')}`,
  });
}

function matchCard(d) {
  const { mt } = d;
  const rows = mt.groups.filter((g) => g.n).map((g) => ({ label: g.label, sub: `${g.range} · 증명 ${g.n}개`, values: { own: { n: 100, k: Math.round(g.own * 100), text: pct(g.own * 100) }, ai: { n: 100, k: Math.round(g.ai * 100), text: pct(g.ai * 100) } } }));
  const forestRows = rhoRows([
    { label: '반영 비율 × 내 처음 증명과 겹침', ask: '내 답을 많이 쓸수록 처음 증명을 닮나', c: mt.linkOwn },
    { label: '반영 비율 × AI 증명과 겹침', ask: '내 답을 많이 쓸수록 AI 증명을 덜 닮나', c: mt.linkAi },
    { label: '반영 비율 × (내 처음 증명과 겹침 − AI 증명과 겹침)', ask: '두 겹침의 차이', c: mt.link },
  ]);
  const high = mt.groups[2];
  const answer = !mt.n ? '1차시·2차시·3차시의 증명 글을 모두 읽은 증명이 아직 없습니다.'
    : `${mt.link.rho == null ? `학생별 상관은 학생 ${LINK_MIN}명부터 계산합니다. ` : `표시한 반영 비율이 높을수록 최종 증명이 내 처음 증명을 더 닮고 AI 증명을 덜 닮습니다(ρ ${n2(mt.link.rho)}, 학생 ${mt.link.n}명). `}${high.n ? `다만 나 70% 이상이라고 한 증명도 AI 증명과 평균 ${pct(high.ai * 100)}가 겹쳐, AI 증명과 비슷한 흔한 풀이일 수 있습니다.` : ''}`;
  const list = (title, items, note) => (items.length ? `<h3 class="grade-sub__title">${escapeHtml(title)} (${items.length}개)</h3>
    ${dashTable(['증명', '표시한 비율', '내 처음 증명과 겹침', 'AI 증명과 겹침'], items.map((r) => ({ head: `${r.code} 명제 ${r.prop}`, cells: [`나 ${Math.round(r.pct)}%`, pct(r.own * 100), pct(r.ai * 100), link(r.code)] })), title)}
    <p class="meta">${escapeHtml(note)}</p>` : '');
  return dashCard({
    id: 'rf-match',
    question: '표시한 비율은 실제 글과 맞았나?',
    answer,
    note: paperNote('reflect', 'matchNote', d),
    body: mt.n ? `${rateBars({ title: '최종 증명의 글이 겹치는 비율: 내 처음 증명 / AI 증명', note: '최종 증명의 연속한 두 글자 묶음 가운데 그 증명에도 있는 비율(문자 이름은 무시)입니다. 증명 글을 모두 읽은 증명만 셉니다.', series: [{ key: 'own', label: '내 1차시 증명과 겹침', tone: 'a' }, { key: 'ai', label: 'AI 2차시 증명과 겹침', tone: 'b' }], rows })}
      ${forestRows.length ? forest({ title: '반영 비율과 글 겹침의 순위 상관 ρ (학생별 평균)', rows: forestRows, digits: 2, left: '← 반대로', right: '함께 →', zeroName: '관계 없음' }) : ''}
      ${list('내 답이 70% 이상이라 했지만 글은 AI 증명에 더 가까운 증명', mt.over, '겹침의 차이가 0.2 넘게 AI 쪽인 것입니다. 손글씨 원본으로 확인해 보세요. 표시를 잘못했거나 AI의 풀이를 고쳐 쓴 것일 수 있습니다.')}
      ${list('AI 답이 많다고 했지만 글은 내 처음 증명에 더 가까운 증명', mt.under, '겹침의 차이가 0.2 넘게 내 처음 증명 쪽인 것입니다. AI의 도움을 받아 내 풀이를 다듬었을 수 있습니다.')}
      <p class="meta">겹침은 같은 식을 쓰면 높아지므로 베꼈다는 뜻이 아니며, AI가 읽은 글에 판독 오류가 있을 수 있습니다. 반영 비율 자체를 고치는 근거가 아니라 참고 자료입니다.</p>` : '<p class="empty-text">비교할 증명이 없습니다.</p>',
  });
}

const CELL_LEVELS = [
  { label: '체크함 · 실제 부족 (맞게 찾음)', mark: '', tone: 5 },
  { label: '체크 안 함 · 만점 (맞음)', mark: '', tone: 4 },
  { label: '체크함 · 만점 (과하게 체크)', mark: '', tone: 3 },
  { label: '체크 안 함 · 실제 부족 (놓침)', mark: '', tone: 1 },
];
function diagnosisCard(d) {
  const { dg } = d;
  if (!dg.n) return dashCard({ id: 'rf-diag', question: '스스로 찾은 보완할 점은 채점과 맞았나?', answer: '1차시를 채점하고 3차시에 보완할 점을 체크한 증명이 아직 없습니다.', note: paperNote('reflect', 'diagnosisNote', d), body: '' });
  const { all, none, found } = dg;
  const answer = `체크한 것 가운데 실제로 1차시에서 부족했던 것은 ${pct((all.precision ?? NaN) * 100)}이고, 실제로 부족했던 것 가운데 체크한 것은 ${pct((all.recall ?? NaN) * 100)}입니다. "보완할 점을 찾지 못했다"를 고른 답이 ${none.n}개(${share(none.n, dg.n)})인데, 이 중 ${none.blind}개(${share(none.blind, none.n)})는 1차시 채점에서 부족한 기준이 있었습니다.`;
  const bars = dg.by.map((x) => {
    const counts = [x.both, x.neither, x.extra, x.missed];
    const sum = counts.reduce((s, v) => s + v, 0) || 1;
    return { label: x.check, shares: counts.map((v) => v / sum), counts, value: x.recall == null ? '–' : share(x.both, x.both + x.missed) };
  });
  return dashCard({
    id: 'rf-diag',
    question: '스스로 찾은 보완할 점은 채점과 맞았나?',
    answer,
    note: paperNote('reflect', 'diagnosisNote', d),
    body: `${rateBars({ title: '체크한 것이 실제와 맞은 정도', note: `1차시와 3차시를 모두 보고 체크가 있는 증명 ${dg.n}개(학생 ${dg.students}명)입니다. 짝이 있는 다섯 기준만 비교합니다.`, series: [{ key: 'recall', label: '실제로 부족했던 것 중 체크함', tone: 'a' }, { key: 'precision', label: '체크한 것 중 실제로 부족했음', tone: 'b' }], rows: [{ label: '다섯 기준 모두', strong: true, values: { recall: { n: all.both + all.missed, k: all.both }, precision: { n: all.both + all.extra, k: all.both } } }, ...dg.by.map((x) => ({ label: x.check, sub: `채점 기준: ${x.title}`, values: { recall: { n: x.both + x.missed, k: x.both }, precision: { n: x.both + x.extra, k: x.both } } }))] })}
      ${stackedBars({ title: '체크와 채점이 만난 네 경우(%)', levels: CELL_LEVELS, wide: true, groups: [{ label: '보완할 점 (채점 기준)', rows: bars.map((b) => ({ label: b.label, shares: b.shares, counts: b.counts, value: b.value, sub: '찾아낸 비율' })) }] })}
      ${dashTable(['', '답 수', '1차시 평균 점수', '실제로 부족한 기준 수(평균)', '체크한 기준 수(평균)'], [
        { head: '하나 이상 체크함', cells: [`${found.n}개`, n1(found.first), n1(found.lacking), n1(found.checked)] },
        { head: '"보완할 점을 찾지 못했다"', cells: [`${none.n}개`, n1(none.first), n1(none.lacking), '0.0'] },
      ], '체크한 학생과 찾지 못한 학생')}
      <p class="meta">${dg.link.rho == null ? `학생별로 체크한 기준 수와 실제 부족한 기준 수의 상관은 학생 ${LINK_MIN}명부터 계산합니다.` : `학생별로 체크한 기준 수와 실제 부족한 기준 수의 순위 상관은 ρ ${n2(dg.link.rho)}입니다(${rhoWord(dg.link)}, 학생 ${dg.link.n}명).`} 체크한 문구와 채점 기준이 완전히 같지는 않습니다. 1차시 증명은 AI를 보기 전에 쓴 것이고 체크는 AI 증명을 본 뒤에 한 것이므로, "과하게 체크"는 AI 증명에서 알게 된 점을 포함할 수 있습니다.</p>`,
  });
}

function aiFlawCard(d) {
  const { ai, ch } = d;
  const answer = !ai.n ? '"AI 증명에서 보완할 점"에 답했고 2차시 증명을 채점한 증명이 아직 없습니다.'
    : `"AI 증명에서 보완할 점"에 내용을 쓴 답은 ${share(ai.wrote, ai.answered)}(${ai.wrote}/${ai.answered})입니다. 채점에서 부족한 기준이 있던 AI 증명에서는 ${of(ai.flawed.k, ai.flawed.n)}, 만점이던 AI 증명에서는 ${of(ai.perfect.k, ai.perfect.n)}가 보완할 점을 썼습니다.`;
  const e = ch.errors;
  return dashCard({
    id: 'rf-aiflaw',
    question: 'AI 증명의 부족한 점을 알아챘나?',
    answer,
    note: paperNote('reflect', 'aiFlawNote', d),
    body: `${ai.n ? rateBars({ title: '"AI 증명에서 보완할 점"에 내용을 쓴 비율', note: '"없음"·"모름" 같은 답은 쓰지 않은 것으로 셉니다. 채점은 2차시에 학생이 옮겨 적은 AI 증명의 점수입니다.', series: [{ key: 'wrote', label: '보완할 점을 씀', tone: 'a' }], rows: [{ label: 'AI 증명에 부족한 기준이 있었음', values: { wrote: ai.flawed } }, { label: 'AI 증명이 만점이었음', values: { wrote: ai.perfect } }] }) : ''}
      ${e.n ? `<p class="meta">대화에서 AI 답에 오류가 있다고 태그한 명제 ${e.n}개 중, 대화 중에 학생이 오류를 짚은 것은 ${of(e.pointed, e.n)}${e.known ? `, 3차시에 AI 증명의 보완할 점을 쓴 것은 ${of(e.wroteFix, e.known)}` : ''}입니다.</p>` : ch.done ? '<p class="meta">확인한 대화에서 AI 답에 오류가 있다고 태그한 명제가 없습니다.</p>' : ''}
      <p class="meta">보완할 점의 내용이 맞는지는 서술 답 탭에서 읽어야 하며, 여기서는 썼는지만 셉니다.</p>`,
  });
}

function diffCell(o) {
  if (o.diff == null) return '–';
  const range = o.lo == null ? `<span class="dz-sub">학생 적음(${o.na}·${o.nb}명)</span>` : `<span class="dz-sub">${signedNum(o.lo, o.digits)} ~ ${signedNum(o.hi, o.digits)}</span>`;
  return `<b>${signedNum(o.diff, o.digits)}</b>${range}`;
}
function chatCard(d) {
  const { ch } = d;
  if (!ch.chats) return dashCard({ id: 'rf-chat', question: 'AI 대화는 반영 비율·점수와 어떻게 이어졌나?', answer: '올린 AI 대화가 없습니다.', note: paperNote('reflect', 'chatNote', d), body: '' });
  const usable = ch.tagRows.filter((t) => t.n);
  const clearly = (t, key) => {
    const o = t.outcomes.find((x) => x.key === key);
    return o.lo != null && (o.lo > 0 || o.hi < 0) ? o : null;
  };
  const found = usable.flatMap((t) => ['pct', 'improve'].map((k) => [t, clearly(t, k)]).filter(([, o]) => o).map(([tag, o]) => `"${tag.label}" 태그가 있는 학생과 없는 학생의 ${o.label} 차이는 ${signedNum(o.diff, o.digits)}${o.unit}`));
  const copyKinds = ch.copyRows.filter((c) => c.n);
  const answer = ch.done
    ? `확인을 끝낸 대화 ${ch.done}개(전체 ${ch.chats}개)에서 학생이 보낸 말은 중앙값 ${ch.turns.median}개입니다. ${found.length ? `차이의 95% 구간이 0을 지나지 않는 것: ${found.join(' / ')}.` : '태그가 있는 학생과 없는 학생 사이에 분명한 차이를 찾지 못했습니다(학생이 적은 태그는 비교하지 않았습니다).'}`
    : `AI 대화 ${ch.chats}개 중 선생님이 확인을 끝낸 대화가 아직 없어 태그 분석은 나오지 않습니다.`;
  const forestFor = (key) => {
    const rows = usable.map((t) => ({ t, o: t.outcomes.find((x) => x.key === key) })).filter(({ o }) => o.lo != null)
      .map(({ t, o }) => ({ label: t.label, sub: `있음 ${o.na}명 · 없음 ${o.nb}명`, value: o.diff, lo: o.lo, hi: o.hi, clear: o.lo > 0 || o.hi < 0 }));
    const meta = OUTCOMES.find((x) => x.key === key);
    return rows.length ? forest({ title: `${meta.label}: 태그가 있는 학생 − 없는 학생`, note: '학생 단위의 평균 차이와 95% 신뢰구간입니다. 양쪽 학생이 3명 이상인 태그만 그립니다.', rows, digits: meta.digits, left: '← 태그 있는 쪽이 낮음', right: '태그 있는 쪽이 높음 →', zeroName: '차이 없음' }) : '';
  };
  const turnLinks = ch.turns.links.filter((l) => l.c.rho != null);
  return dashCard({
    id: 'rf-chat',
    question: 'AI 대화는 반영 비율·점수와 어떻게 이어졌나?',
    answer,
    note: paperNote('reflect', 'chatNote', d),
    body: `${ch.done < ch.chats ? notice('warn', `확인을 끝낸 대화는 ${ch.done}개입니다`, '태그와 옮겨 적은 방법은 선생님이 확인을 끝낸 대화만 셉니다. 나머지를 확인하면 결과가 바뀝니다.') : ''}
      ${ch.done ? `${dashTable(['대화 태그', '있는 학생', '없는 학생', ...OUTCOMES.map((o) => `${o.label}: 차이 [95% 구간]`)], ch.tagRows.map((t) => ({ head: t.label, cells: [`${t.n}명`, `${t.none}명`, ...t.outcomes.map(diffCell)] })), '대화 태그와 결과')}
      <p class="meta">태그는 명제마다 붙인 것을 학생 단위로 합쳤습니다(어느 명제에서든 붙었으면 "있음"). 비교한 태그가 많아 보정하지 않았으니 한두 개의 차이로 결론짓지 마세요.</p>
      ${forestFor('pct')}${forestFor('improve')}
      ${turnLinks.length ? dashTable(['결과', '학생 수', '보낸 말 수와의 순위 상관 ρ', '읽기'], turnLinks.map((l) => ({ head: l.label, cells: [`${l.c.n}명`, n2(l.c.rho), escapeHtml(rhoWord(l.c))] })), '보낸 말의 수와 결과') : `<p class="meta">학생이 보낸 말의 수와 결과의 상관은 학생 ${LINK_MIN}명부터 계산합니다.</p>`}
      ${copyKinds.length ? `<h3 class="grade-sub__title">2차시에 옮겨 적은 방법별 결과 (비교한 증명 ${ch.copyN}개)</h3>
        ${dashTable(['옮겨 적은 방법', '증명 수', 'AI 증명 점수', '최종 점수', '점수 향상', '나의 답변 비율'], copyKinds.map((c) => ({ head: c.label, cells: [`${c.n}개`, n1(c.s2), n1(c.s3), s1(c.improve), pct(c.pct)] })), '옮겨 적은 방법별 결과')}` : ''}` : ''}
      ${ch.notes.length ? `<details class="disclosure"><summary>대화 메모 모아 보기 (${ch.notes.length}개)</summary>
        <ul class="an-open-list">${ch.notes.map((x) => `<li><span>${chatLink(x.code)}</span><span class="meta">${escapeHtml(x.note)}</span></li>`).join('')}</ul></details>` : ''}`,
  });
}

function studentsCard(d) {
  const { students, ch } = d;
  const by = new Map(ch.per.map((x) => [x.code, x]));
  const list = [...students].sort((a, b) => b.pct - a.pct || a.code.localeCompare(b.code));
  return dashCard({
    id: 'rf-students',
    question: '학생 한 명씩 보면?',
    answer: `반영 비율을 표시한 학생 ${students.length}명입니다. 반영 비율이 높은 순서입니다.`,
    note: paperNote('reflect', 'studentsNote', d),
    body: `<details class="disclosure"><summary>학생별 표 (${students.length}명)</summary>
      ${dashTable(['연구 번호', '반', '나의 답변 비율(평균)', '1차시', 'AI', '최종', '향상', '보낸 말', '대화 태그'], list.map((s) => {
        const c = by.get(s.code);
        return { head: s.code, cells: [`${s.klass}반`, pct(s.pct), n1(s.s1), n1(s.s2), n1(s.s3), s1(s.improve), c ? `${c.turns}개` : '–', c ? (c.tags.size ? escapeHtml([...c.tags].map(tagName).join(', ')) : '없음') : '확인 전'] };
      }), '학생별 반영 비율과 결과')}
      <p class="meta">연구 번호를 누르면 학생별 결과 화면으로 갑니다. 대화 태그는 확인을 끝낸 대화만 나옵니다.</p></details>`.replace(/<th scope="row">(P\d\d)<\/th>/g, '<th scope="row"><a href="#/admin/paper/students/$1">$1</a></th>'),
  });
}

function robustCard(allItems, view) {
  const r = robustness(allItems.filter((i) => view.prop === 'all' || i.prop === view.prop), view.source);
  const have = r.sets.filter((s) => s.c.rho != null);
  const answer = have.length < 2 ? '학생 10명 이상이 갖춰진 묶음이 둘보다 적어 비교할 수 없습니다.'
    : `반영 비율과 점수 향상의 상관을 학생 고르기 ${have.length}가지로 다시 구했습니다: ${have.map((s) => `${s.label} ${n2(s.c.rho)}`).join(', ')}.`;
  return dashCard({
    id: 'rf-robust',
    question: '확인한 답만 써도 같은 결과인가?',
    answer,
    note: paperNote('reflect', 'robustNote', r, have),
    body: `${have.length ? forest({ title: '반영 비율 × 점수 향상의 순위 상관 ρ: 학생 고르기별', rows: have.map((s) => ({ label: s.label, sub: `학생 ${s.c.n}명 · 나의 답변 평균 ${pct(s.mean)}`, value: s.c.rho, lo: s.c.lo, hi: s.c.hi, clear: s.c.lo > 0 || s.c.hi < 0 })), digits: 2, left: '← 반대로', right: '함께 →', zeroName: '관계 없음' }) : ''}
      ${dashTable(['학생 고르기', '반영 비율을 읽은 증명', '학생 수', '나의 답변 비율(평균)', 'ρ'], r.sets.map((s) => ({ head: s.label, cells: [`${s.rows.length}개`, `${s.students.length}명`, pct(s.mean), n2(s.c.rho)] })), '학생 고르기별 결과')}
      <p class="meta">위의 반·명제 조건은 이 칸의 반 묶음에는 적용되지 않습니다(명제 조건만 따름). 점수 출처는 지금 고른 것을 씁니다.</p>`,
  });
}

function terms(d) {
  const { over: o, ef, dg, mt } = d;
  const c = ef.links[0].c;
  return [
    { name: '나의 답변 비율 (반영 비율)', mean: '학생이 3차시 활동지에서 최종 증명 가운데 자기 답이 차지한 만큼 색칠(또는 숫자로 표시)한 값입니다. 한 칸이 10%이고 반 칸까지 표시할 수 있습니다.', read: '높을수록 내 답을 많이 썼고, 낮을수록 AI의 답을 많이 썼다는 뜻입니다. 학생이 스스로 표시한 값입니다.', here: `학생별 평균은 ${Math.round(o.mean)}%입니다.` },
    { name: '반영 비율 유형', mean: '나 30% 이하(AI 답을 많이 씀), 35~65%(반반), 70% 이상(내 답을 많이 씀)으로 나눈 세 유형입니다.', read: '평균 하나로는 "반반"처럼 보여도 실제로는 두 무리로 나뉠 수 있어 유형 비율을 함께 봅니다.', here: whereLine(o) },
    { name: '순위 상관 ρ (스피어만)', mean: '두 값의 순위가 함께 오르내리는 정도입니다. 학생마다 평균을 낸 값으로 계산하고 학생이 10명 이상일 때만 냅니다. 구간은 어림한 95% 신뢰구간입니다.', read: '+1에 가까우면 함께 높고, −1에 가까우면 반대로 가며, 0이면 관계가 보이지 않습니다. 상관이 있어도 원인과 결과를 뜻하지 않습니다.', here: c.rho == null ? '' : `반영 비율과 향상의 ρ는 ${n2(c.rho)}입니다.` },
    { name: '처음 점수를 같게 보고 (편상관)', mean: '1차시 점수가 비슷한 학생끼리 비교한다고 가정하고, 반영 비율과 최종 점수의 관계에서 1차시 점수의 영향을 뺀 상관입니다.', read: '처음에 잘 쓴 학생이 내 답을 더 많이 쓰고 최종도 높았다면 원래 상관이 부풀려질 수 있어, 이 값과 비교합니다.', here: '' },
    { name: '글 겹침', mean: '최종 증명의 연속한 두 글자 묶음(문자 이름은 무시) 가운데 다른 증명에도 있는 비율입니다. 내 1차시 증명, AI의 2차시 증명 각각과 견줍니다.', read: '반영 비율을 표시한 값이 실제 글과 맞는지 보는 참고 자료입니다. 같은 식을 쓰면 높아지므로 베꼈다는 뜻이 아닙니다.', here: mt.link.rho == null ? '' : `반영 비율과 (내 처음 증명과 겹침 − AI 증명과 겹침)의 ρ는 ${n2(mt.link.rho)}입니다.` },
    { name: '맞게 찾음 · 놓침 · 과하게 체크', mean: '3차시에 체크한 보완할 점과 1차시 채점(짝이 되는 기준이 만점보다 낮은가)을 견준 네 경우입니다: 체크함·부족(맞게 찾음), 체크 안 함·부족(놓침), 체크함·만점(과하게 체크), 체크 안 함·만점(맞음).', read: '"찾아낸 비율"은 실제로 부족했던 것 중 체크한 비율(재현율), "맞은 비율"은 체크한 것 중 실제로 부족했던 비율(정밀도)입니다.', here: dg.n ? `전체 찾아낸 비율 ${pct((dg.all.recall ?? NaN) * 100)}, 맞은 비율 ${pct((dg.all.precision ?? NaN) * 100)}입니다.` : '' },
    { name: '대화 태그와 차이의 95% 구간', mean: '선생님이 확인한 AI 대화에서 그 태그가 붙은 학생과 붙지 않은 학생의 평균 차이이고, 구간은 각 집단에서 학생을 다시 뽑아 구했습니다(5,000번).', read: '구간이 0을 지나지 않으면 차이의 방향을 어느 정도 믿을 수 있습니다. 한쪽 학생이 3명보다 적으면 구하지 않습니다. 태그를 많이 비교했으니 보정하지 않은 탐색 결과입니다.', here: '' },
    { name: '옮겨 적은 방법', mean: '2차시 활동지에 옮겨 적은 증명을 MIZOU 대화의 AI 답과 견주어 선생님이 고른 결과입니다(거의 그대로, 줄여서, 고쳐서 등).', read: '2차시 점수는 학생이 옮겨 적은 AI 증명의 점수이므로 옮겨 적는 과정의 영향이 섞여 있습니다.', here: '' },
  ];
}

const CAUTION = '반영 비율과 체크는 학생이 직접 표시한 값이고, 색칠이 애매한 표시는 AI가 읽은 값일 수 있습니다. 대화 태그와 메모는 선생님이 붙인 것이고 비교 집단이 없습니다. 상관과 집단 차이는 원인을 뜻하지 않으며, 여러 비교를 보정하지 않은 탐색 분석이므로 보고서에는 그렇게 밝혀 주세요. 채점과 확인이 늘면 값이 바뀝니다.';

/** 반영 비율과 자기 진단 탭 */
export function reflectSection(all, view, usable) {
  const d = reflectData(all, view, usable);
  const title = `<h2 id="pa-ratio" class="visually-hidden">반영 비율과 자기 진단${view.prop === 'all' ? '' : `, 명제 ${view.prop}`}</h2>`;
  if (!d.rows.length) {
    return `<div class="dash">${title}${toolbar(view)}${qualityBox(d.over)}${notice('eye', '반영 비율을 읽은 답이 아직 없습니다', '3차시 활동지의 반영 비율을 읽은 답이 있으면 여기에 결과가 나옵니다.')}${diagnosisCard(d)}${chatCard(d)}</div>`;
  }
  return `<div class="dash">${title}
    ${toolbar(view)}
    ${hero(d)}
    ${d.students.length < 20 ? notice('warn', `학생 ${d.students.length}명의 결과입니다`, '학생이 적어 전체 학생의 경향으로 볼 수 없습니다. 상관은 학생 10명부터 계산합니다.') : ''}
    ${highlights(d)}
    ${qualityBox(d.over)}
    ${jumpBar([['rf-ratio', '반영 비율'], ['rf-effect', '점수와의 관계'], ['rf-match', '실제 글과 일치'], ['rf-diag', '자기 진단'], ['rf-aiflaw', 'AI 증명의 부족한 점'], ['rf-chat', 'AI 대화'], ['rf-students', '학생별'], ['rf-robust', '결과 확인'], ['rf-terms', '용어 설명']])}
    ${ratioCard(d, view)}
    ${effectCard(d)}
    ${matchCard(d)}
    ${diagnosisCard(d)}
    ${aiFlawCard(d)}
    ${chatCard(d)}
    ${studentsCard(d)}
    ${robustCard(all, view)}
    ${notice('eye', '결과를 읽을 때 주의할 점', CAUTION)}
    ${glossary('rf-terms', '용어 설명: 이 숫자들은 무엇을 뜻하나요? (눌러서 열기·접기)', terms(d))}
  </div>`;
}

/** 한눈에 보기의 이 칸. 이 탭과 같은 계산을 쓴다(반·점수 출처·확인한 답만 조건을 따름) */
export function reflectOverviewCard(all, view, usable, href) {
  const head = `<div class="section-head"><h2 id="ov-reflect" class="section-title">반영 비율과 자기 진단</h2><a class="button button--ghost button--small" href="${href}">자세히 보기</a></div>`;
  const d = reflectData(all, { ...view, prop: 'all' }, usable);
  const { over: o, dg, ef, mt, ch } = d;
  if (!d.rows.length) return `<article class="panel an-card an-card--wide" aria-labelledby="ov-reflect">${head}<p class="empty-text">반영 비율을 읽은 답이 아직 없습니다.</p></article>`;
  const bits = [
    headline(o),
    polar(o),
    dg.n ? `"보완할 점을 찾지 못했다"를 고른 답은 ${share(dg.none.n, dg.n)}이고, 체크한 것의 ${pct((dg.all.precision ?? NaN) * 100)}가 실제로 부족했던 기준이었습니다.` : '',
    mt.link.rho == null ? '' : `표시한 비율과 실제 글의 겹침은 ρ ${n2(mt.link.rho)}로 이어집니다.`,
  ].filter(Boolean).join(' ');
  const c = ef.links[0].c;
  return `<article class="panel an-card an-card--wide" aria-labelledby="ov-reflect">${head}
    <p class="dash-card__answer">${escapeHtml(bits)}</p>
    ${explainFold(paperNote('reflect', 'reflectOverviewNote'), '이 칸 풀어 읽기: 무엇을 보여 주나요?')}
    <div class="ov-survey ov-score">
      <div class="dash-hero__main"><span class="dash-hero__eyebrow">나의 답변 비율의 평균</span>${meter(o.mean)}
        <p class="meta">반영 비율을 읽은 증명 ${o.marked}개(확인한 것 ${o.confirmed}개), 학생 ${d.students.length}명.${ch.chats ? ` 확인한 AI 대화 ${ch.done}/${ch.chats}개.` : ''}</p></div>
      ${stackedBars({ title: '반영 비율 유형별 비율(%)', levels: TYPE_LEVELS, wide: true, groups: [{ label: '반영 비율 유형', rows: [o.all, ...o.byProp.filter((r) => r.n)].map((r) => ({ label: r.label, shares: r.shares, counts: r.counts, value: r.mean == null ? '–' : `${Math.round(r.mean)}%`, sub: `${r.n}개` })) }] })}
    </div>
    <p class="meta">${c.rho == null ? '' : `반영 비율과 점수 향상의 순위 상관은 ρ ${n2(c.rho)}(학생 ${c.n}명)입니다. `}반영 비율은 학생이 직접 표시한 값이며 상관은 원인을 뜻하지 않습니다.</p>
  </article>`;
}

const csvValue = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : '') : v ?? '');
/** 결과표: 묶은 값만(학생별 값은 넣지 않음) */
export function reflectCsv(all, view, usable) {
  const d = reflectData(all, view, usable);
  const head = ['구분', '이름', '학생 또는 증명 수', '값 1', '값 2', '값 3', '구간 아래', '구간 위', '설명'];
  const rows = [
    ...[d.over.all, ...d.over.byProp, ...d.over.byClass].map((r) => ['반영 비율 유형', r.label, r.n, r.counts[0], r.counts[1], r.counts[2], '', '', '값 1~3: AI 답을 많이 씀(나 30% 이하), 반반(35~65%), 내 답을 많이 씀(70% 이상)의 증명 수. 평균 나 비율 ' + csvValue(r.mean)]),
    ...d.ef.links.map((l) => ['반영 비율과 점수의 상관 ρ', l.label, l.c.n, l.c.rho, '', '', l.c.lo, l.c.hi, l.ask]),
    ...d.ef.groups.map((g) => ['반영 비율 유형별 점수', g.label, g.graded, g.v[1], g.v[2], g.v[3], '', '', '값 1~3: 1차시, AI, 최종 평균']),
    ...d.mt.groups.map((g) => ['글 겹침', g.label, g.n, g.own, g.ai, g.diff, '', '', '값 1~3: 내 처음 증명과 겹침, AI 증명과 겹침, 차이']),
    ...d.dg.by.map((x) => ['자기 진단', x.check, x.both + x.missed + x.extra + x.neither, x.both, x.missed, x.extra, x.recall, x.precision, '값 1~3: 맞게 찾음, 놓침, 과하게 체크. 구간 자리는 찾아낸 비율, 맞은 비율']),
    ...d.ch.tagRows.flatMap((t) => t.outcomes.map((o) => ['대화 태그의 차이', `${t.label} / ${o.label}`, t.n, o.diff, o.na, o.nb, o.lo, o.hi, '값 1~3: 차이, 있는 학생 수, 없는 학생 수'])),
  ];
  return toCsv([head, ...rows.map((r) => head.map((_, i) => csvValue(r[i])))]);
}
/** 학생별: 연구 번호만 */
export function reflectStudentsCsv(all, view, usable) {
  const d = reflectData(all, view, usable);
  const by = new Map(d.ch.per.map((x) => [x.code, x]));
  const head = ['연구 번호', '반', '반영 비율을 읽은 명제 수', '나의 답변 비율(평균 %)', '1차시 점수', 'AI 증명 점수', '최종 점수', '향상', '내 처음 증명과 겹침', 'AI 증명과 겹침', '학생이 보낸 말', '대화 태그', '대화 확인'];
  return toCsv([head, ...d.students.map((s) => {
    const c = by.get(s.code);
    return [s.code, s.klass, s.n, s.pct, s.s1, s.s2, s.s3, s.improve, s.own, s.ai, c?.turns, c ? [...c.tags].map(tagName).join('; ') : '', c ? 'Y' : 'N'].map(csvValue);
  })]);
}
