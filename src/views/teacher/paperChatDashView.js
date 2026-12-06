// 연구 분석 > AI 대화 (2026-12-06 새로 만듦)와 "한눈에 보기"의 이 칸.
// 계산은 services/paperChatStats.js. 2차시에 학생이 MIZOU와 나눈 대화(이름을 지움)와 선생님이 확인한 태그·옮겨 적은 방법·메모를 센다.
// 화면과 CSV에는 연구 번호만 쓰고, 저장하거나 보내지 않는다. 대화 태그를 붙이는 화면은 위쪽 "AI 대화" 탭에 그대로 있다.

import { COPY_OPTIONS, paperProblem } from '../../data/paperStudy.js';
import { toCsv } from '../../services/paperAnalysis.js';
import { unitRows, studentRows } from '../../services/paperAnswerStats.js';
import { chatDash, MESSAGE_LENGTH_BINS } from '../../services/paperChatStats.js';
import { MEMO_THEMES, memoInsights } from '../../services/paperMemoStats.js';
import { CHAT_TAGS } from '../../services/paperReflectStats.js';
import { paperChats } from '../../state/paperStore.js';
import { columns, wordCloud } from '../../ui/charts.js';
import { notice } from '../../ui/components.js';
import { choiceChips, dashCard, dashTable, explainFold, findings, glossary, jumpBar, rateBars, signedNum, stackedBars } from '../../ui/dashboard.js';
import { escapeHtml } from '../../ui/dom.js';
import { paperNote } from './paperNotes.js';
import { statementHtml } from '../../ui/mathText.js';

const n1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–');
const pc = (v) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '–');
const share = (k, n) => (n ? `${Math.round((k / n) * 100)}%` : '–');
const of = (k, n) => (n ? `${share(k, n)} (${k}/${n})` : '해당 없음');
const tagName = (id) => CHAT_TAGS.find((t) => t.id === id)?.label ?? id;
const copyName = (id) => COPY_OPTIONS.find((o) => o.id === id)?.label ?? id;
const chatLink = (code) => `<a href="#/admin/paper/chats/${escapeHtml(code)}">${escapeHtml(code)}</a>`;
const LENGTH_LEVELS = MESSAGE_LENGTH_BINS.map((b) => ({ label: b.label, mark: '', tone: b.tone }));

function toolbar(view) {
  return `<div class="dash-toolbar dash-toolbar--start">
      ${choiceChips({ name: 'prop', legend: '명제', value: String(view.prop), options: [['all', '1~3 모두'], ['1', '명제 1'], ['2', '명제 2'], ['3', '명제 3']].map(([id, label]) => ({ id, label })) })}
      ${choiceChips({ name: 'klass', legend: '반', value: view.klass, options: [['all', '전체'], ['9', '9반'], ['10', '10반']].map(([id, label]) => ({ id, label })) })}
    </div>
    <div class="dash-toolbar">
      <p class="meta">태그와 옮겨 적은 방법은 선생님이 확인을 끝낸 대화만 셉니다. 말의 수와 길이는 모든 대화로 셉니다.</p>
      <div class="actions actions--start"><a class="button button--secondary button--small" href="#/admin/paper/chats">대화 확인·태그 붙이기</a><button type="button" class="button button--ghost button--small" data-action="chat-csv">결과표 CSV</button><button type="button" class="button button--ghost button--small" data-action="chat-students-csv">학생별 CSV</button><button type="button" class="button button--ghost button--small" data-jump="ch-terms">용어 설명 보기</button></div>
    </div>
    ${view.prop === 'all' ? '' : `<p class="proposition__statement paper-statement">${statementHtml(paperProblem(view.prop).statement)}</p>`}`;
}

export function chatData(all, view) {
  const chats = paperChats().filter((c) => view.klass === 'all' || String(Number(c.class)) === view.klass);
  const props = view.prop === 'all' ? [1, 2, 3] : [view.prop];
  return chatDash(chats, all, props);
}

const headline = (d) => `학생 ${d.n}명의 대화에서 학생이 보낸 말은 모두 ${d.turns.total}개이고, 한 학생당 중앙값 ${d.turns.median ?? '–'}개입니다.`;
const tagShare = (d, id) => {
  const t = d.tagRows.find((x) => x.id === id);
  return t ? { k: t.chats, n: d.done } : { k: 0, n: 0 };
};

function hero(d) {
  const short = d.lengths.n ? d.lengths.bins[0] / d.lengths.n : null;
  const chips = [
    ['확인한 대화', `${d.done}/${d.n}`, d.done < d.n ? `확인 전 ${d.n - d.done}개는 태그가 빠집니다` : '모두 확인함'],
    ['학생이 보낸 말의 길이(중앙값)', d.lengths.median == null ? '–' : `${d.lengths.median}자`, `10자 이하 ${pc(short)} · AI 답은 중앙값 ${d.lengths.aiMedian ?? '–'}자`],
    ['학생 태그가 붙은 대화', d.done ? `${d.anyTag}개` : '–', d.done ? `확인한 대화의 ${share(d.anyTag, d.done)}` : '확인한 대화가 없습니다'],
    ['AI 답에 오류가 있다고 본 명제', d.errors.units ? `${d.errors.err}개` : '–', d.errors.units ? `확인한 대화의 명제 ${d.errors.units}개 중` : ''],
  ];
  return `<section class="panel dash-hero" aria-labelledby="ch-hero">
    <h2 id="ch-hero" class="dash-hero__title">${escapeHtml(headline(d))}</h2>
    <div class="dash-hero__body"><div class="dash-hero__main"><span class="dash-hero__eyebrow">학생 한 명이 보낸 말 (중앙값)</span>
        <span class="dash-hero__value"><span>${d.turns.median ?? '–'}개</span></span>
        <span class="dash-hero__eyebrow">평균 ${n1(d.turns.mean)}개 · 가장 많이 보낸 학생 ${d.turns.max ?? '–'}개</span></div>
      <dl class="dash-hero__chips">${chips.map(([k, v, sub]) => `<div><dt>${escapeHtml(k)}</dt><dd><b>${escapeHtml(v)}</b><span>${escapeHtml(sub)}</span></dd></div>`).join('')}</dl>
    </div>
    <p class="dash-hero__why">대화는 AI가 먼저 말을 걸었고, 시각과 사용한 AI 모델 기록은 없습니다. 같은 학생이 다시 접속해 이어 간 대화는 하나로 셉니다.</p>
  </section>`;
}

function highlights(d) {
  const e = d.errors;
  const student = d.tagRows.filter((t) => t.scope === 'student').sort((a, b) => b.chats - a.chats)[0];
  const copy = [...d.copy].sort((a, b) => b.n - a.n)[0];
  return findings([
    { kicker: '10자 이하의 짧은 말', value: pc(d.lengths.n ? d.lengths.bins[0] / d.lengths.n : null), text: `학생이 보낸 말 ${d.lengths.n}개 중. 가장 긴 말은 ${d.lengths.longest ?? '–'}자입니다.`, tone: 'info' },
    { kicker: '가장 많이 붙은 학생 태그', value: student?.chats ? student.label : '–', text: student?.chats ? `확인한 대화 ${d.done}개 중 ${student.chats}개(${share(student.chats, d.done)})` : '확인한 대화에 붙은 학생 태그가 없습니다.', tone: 'info' },
    { kicker: 'AI 오류를 학생이 짚은 비율', value: e.err ? share(e.pointed.err.k, e.pointed.err.n) : '–', text: e.err ? `AI 답에 오류가 있는 명제 ${e.err}개 중 ${e.pointed.err.k}개에서 "AI 오류 지적" 태그가 붙었습니다.` : '오류가 있다고 본 명제가 없습니다.', tone: e.err && e.pointed.err.k / e.err < 0.5 ? 'weak' : 'info' },
    { kicker: '2차시에 옮겨 적은 방법 1위', value: copy?.n ? copy.label : '–', text: copy?.n ? `비교한 증명 ${d.copyN}개 중 ${copy.n}개(${share(copy.n, d.copyN)})` : '비교한 증명이 없습니다.', tone: 'info' },
  ]);
}

function qualityBox(d) {
  const percent = d.n ? Math.round((d.done / d.n) * 100) : 0;
  return `<section class="panel dash-coverage" aria-labelledby="ch-cov">
    <h2 id="ch-cov" class="dash-coverage__title">대화 확인 진행: 대화 ${d.n}개 중 ${d.done}개 확인 (${percent}%)</h2>
    <div class="dash-coverage__bar" role="img" aria-label="대화 ${d.n}개 중 ${d.done}개 확인"><span style="width:${percent}%"></span></div>
    <p class="meta">확인 전 대화에는 말이 어느 명제를 다루는지 확인이 필요한 말이 ${d.unresolved}개 있습니다. 다시 접속해 이어 간 대화 표시는 ${d.breaks}곳입니다. 태그와 옮겨 적은 방법은 확인한 대화만 세므로, 나머지를 확인하면 값이 바뀝니다.</p>
  </section>`;
}

// ── 질문 카드 ──
function useCard(d) {
  const answer = `학생이 보낸 말은 대화마다 중앙값 ${d.turns.median ?? '–'}개이고, 한 말은 중앙값 ${d.lengths.median ?? '–'}자로 짧습니다. AI의 답은 중앙값 ${d.lengths.aiMedian ?? '–'}자입니다. 말이 가장 많은 대화는 ${d.turns.max ?? '–'}개입니다.`;
  const byClassRows = [{ label: '전체', lens: d.rows.flatMap((r) => r.studentLens) }, ...[9, 10].map((k) => ({ label: `${k}반`, lens: d.rows.filter((r) => r.klass === k).flatMap((r) => r.studentLens) }))].filter((r, i) => i === 0 || r.lens.length);
  return dashCard({
    id: 'ch-use',
    question: '학생들은 MIZOU를 얼마나, 어떻게 썼나?',
    answer,
    note: paperNote('chat', 'useNote', d),
    body: `${d.n ? columns({ title: '학생이 보낸 말의 수', note: `대화 ${d.n}개입니다. 인사처럼 짧은 말도 셌습니다.`, bins: d.turns.bins.map((b) => ({ label: b.label, full: `${b.label}개`, count: b.count, tip: `${b.label}개: ${b.count}명` })), axisLabel: '학생 한 명이 보낸 말의 수', unit: '명' }) : ''}
      ${stackedBars({ title: '학생이 보낸 말의 길이(%)', note: '글자 수는 공백을 뺀 것이고, 오른쪽은 중앙값입니다.', levels: LENGTH_LEVELS, wide: true, groups: [{ label: '말의 길이', rows: byClassRows.map((r) => ({ label: r.label, shares: MESSAGE_LENGTH_BINS.map((b) => (r.lens.length ? r.lens.filter(b.test).length / r.lens.length : 0)), counts: MESSAGE_LENGTH_BINS.map((b) => r.lens.filter(b.test).length), value: r.lens.length ? `${[...r.lens].sort((a, b) => a - b)[Math.floor((r.lens.length - 1) / 2)]}자` : '–', sub: `${r.lens.length}개` })) }] })}
      ${dashTable(['', '대화(명제 단위)', '학생이 보낸 말(평균)', 'AI의 말(평균)'], d.byProp.map((p) => ({ head: `명제 ${p.prop}`, cells: [`${p.n}개`, n1(p.turns), n1(p.aiTurns)] })), '명제별 말의 수')}
      ${dashTable(['반', '대화', '확인한 대화', '학생이 보낸 말 합계', '말 수 중앙값'], d.byClass.filter((c) => c.n).map((c) => ({ head: `${c.klass}반`, cells: [`${c.n}개`, `${c.done}개`, `${c.msgs}개`, `${c.turns ?? '–'}개`] })), '반별 대화')}
      <p class="meta">한 말이 여러 명제를 다루면 명제마다 셉니다. 말이 짧은 것이 성의가 없다는 뜻은 아닙니다("증명해 줘"처럼 짧은 요청일 수 있습니다).</p>`,
  });
}

function tagCard(d) {
  if (!d.done) return dashCard({ id: 'ch-tags', question: '어떤 질문과 반응이 많았나?', answer: '확인을 끝낸 대화가 아직 없어 태그 결과는 나오지 않습니다.', note: paperNote('chat', 'tagNote', d), body: '' });
  const student = d.tagRows.filter((t) => t.scope === 'student');
  const top = [...student].sort((a, b) => b.chats - a.chats)[0];
  const answer = `확인한 대화 ${d.done}개 중 학생 태그가 하나라도 붙은 대화는 ${d.anyTag}개(${share(d.anyTag, d.done)})입니다.${top?.chats ? ` 가장 많이 붙은 것은 "${top.label}"(${top.chats}개 대화)입니다.` : ''}`;
  const lead = d.tagRows.find((t) => t.id === 'led-by-ai');
  return dashCard({
    id: 'ch-tags',
    question: '어떤 질문과 반응이 많았나? (태그)',
    answer,
    note: paperNote('chat', 'tagNote', d),
    body: `${rateBars({ title: '태그가 붙은 대화의 비율', note: '대화 하나에 어느 명제에서든 붙었으면 셉니다. 학생 태그는 학생의 말에, "AI 답에 오류"는 AI의 말에, "AI 주장에 끌려감"은 대화 전체에 붙입니다.', series: [{ key: 'v', label: '태그가 붙은 대화', tone: 'a' }], rows: d.tagRows.map((t) => ({ label: t.label, sub: t.desc, values: { v: { k: t.chats, n: d.done } } })) })}
      ${dashTable(['태그', '대화 수', ...d.byProp.map((p) => `명제 ${p.prop}`), '붙은 말 수'], d.tagRows.map((t) => ({ head: t.label, cells: [`${t.chats}개`, ...t.byProp.map((x) => `${x.k}/${x.n}`), t.messages == null ? '–' : `${t.messages}/${d.studentMsgsDone}`] })), '태그별 결과')}
      ${d.pairs.length ? `<h3 class="grade-sub__title">한 대화에 함께 붙은 학생 태그</h3>${dashTable(['함께 붙은 두 태그', '대화 수'], d.pairs.map((p) => ({ head: p.ids.map(tagName).join(' + '), cells: [`${p.count}개`] })), '함께 붙은 태그')}` : ''}
      <p class="meta">명제 칸의 숫자는 "붙은 증명 / 확인한 대화의 명제 수"입니다. 태그는 선생님이 직접 붙인 것이고 AI 제안은 참고용입니다.${lead && lead.chats ? ` "AI 주장에 끌려감"이 붙은 대화는 ${lead.chats}개입니다.` : ''}</p>`,
  });
}

function aiCard(d) {
  const e = d.errors;
  if (!e.units) return dashCard({ id: 'ch-ai', question: 'AI의 답에는 오류가 있었나, 학생은 알아챘나?', answer: '확인한 대화에서 비교할 명제가 아직 없습니다.', note: paperNote('chat', 'aiNote', d), body: '' });
  const answer = e.err
    ? `확인한 대화의 명제 ${e.units}개 중 AI 답에 오류가 있다고 본 명제는 ${e.err}개(${share(e.err, e.units)})입니다. 그 가운데 학생이 대화에서 오류를 짚은 것은 ${of(e.pointed.err.k, e.pointed.err.n)}, "AI 주장에 끌려감"이 붙은 것은 ${of(e.led.err.k, e.led.err.n)}입니다.`
    : `확인한 대화의 명제 ${e.units}개에서 AI 답에 오류가 있다고 본 것은 없습니다.`;
  return dashCard({
    id: 'ch-ai',
    question: 'AI의 답에는 오류가 있었나, 학생은 알아챘나?',
    answer,
    note: paperNote('chat', 'aiNote', d),
    body: `${rateBars({ title: '명제별로 AI 답에 오류가 있었던 비율', series: [{ key: 'v', label: '오류가 있다고 본 명제', tone: 'a' }], rows: [{ label: '전체', strong: true, values: { v: { k: e.err, n: e.units } } }, ...e.byProp.filter((p) => p.n).map((p) => ({ label: `명제 ${p.prop}`, values: { v: { k: p.k, n: p.n } } }))] })}
      ${e.err ? rateBars({ title: 'AI 답에 오류가 있었는지에 따른 학생의 반응', series: [{ key: 'pointed', label: '대화에서 오류를 짚음', tone: 'a' }, { key: 'led', label: 'AI 주장에 끌려감', tone: 'b' }], rows: [{ label: 'AI 답에 오류가 있던 명제', strong: true, values: { pointed: e.pointed.err, led: e.led.err } }, { label: '오류가 없던 명제', values: { pointed: e.pointed.none, led: e.led.none } }] }) : ''}
      ${e.wroteFix.err.n + e.wroteFix.none.n ? rateBars({ title: '3차시에 "AI 증명에서 보완할 점"을 쓴 비율', note: '"없음"·"모름"은 쓰지 않은 것으로 셉니다. 보완할 점의 내용이 맞는지는 서술 답 탭에서 읽어야 합니다.', series: [{ key: 'v', label: '보완할 점을 씀', tone: 'a' }], rows: [{ label: 'AI 답에 오류가 있던 명제', values: { v: e.wroteFix.err } }, { label: '오류가 없던 명제', values: { v: e.wroteFix.none } }] }) : ''}
      <p class="meta">오류가 없는데 "AI 오류 지적"이 붙은 것은 학생이 맞는 답을 의심한 경우입니다. 태그는 선생님의 판단이며, 비교 집단이 없어 AI 때문이라고 단정할 수 없습니다.</p>`,
  });
}

function copyCard(d) {
  if (!d.copyN) return dashCard({ id: 'ch-copy', question: '2차시에 AI의 증명을 어떻게 옮겨 적었나?', answer: '옮겨 적은 방법을 비교한 증명이 아직 없습니다(대화 확인 화면에서 고릅니다).', note: paperNote('chat', 'copyNote', d), body: '' });
  const top = [...d.copy].sort((a, b) => b.n - a.n)[0];
  const answer = `비교한 증명 ${d.copyN}개 중 "${top.label}"가 ${top.n}개(${share(top.n, d.copyN)})로 가장 많습니다.`;
  return dashCard({
    id: 'ch-copy',
    question: '2차시에 AI의 증명을 어떻게 옮겨 적었나?',
    answer,
    note: paperNote('chat', 'copyNote', d),
    body: `${rateBars({ title: '옮겨 적은 방법', series: [{ key: 'v', label: '증명의 비율', tone: 'a' }], rows: d.copy.map((c) => ({ label: c.label, values: { v: { k: c.n, n: d.copyN } } })) })}
      ${dashTable(['고른 방법', '증명 수', 'AI 답과 겹침(평균)', '옮긴 증명 길이 ÷ AI 답 길이(평균)', '겹침을 잰 증명'], d.copy.filter((c) => c.n).map((c) => ({ head: c.label, cells: [`${c.n}개`, pc(c.match), pc(c.length), `${c.matched}개`] })), '옮겨 적은 방법과 AI 답 겹침')}
      <p class="meta">"AI 답과 겹침"은 옮겨 적은 증명의 연속한 두 글자 묶음 가운데 가장 비슷한 AI 답에도 있는 비율입니다. 선생님이 고른 방법과 겹침이 함께 움직이면(거의 그대로일수록 겹침이 큼) 고른 기준이 글과 맞는다고 볼 수 있습니다. 같은 식을 쓰면 겹치므로 베꼈다는 뜻은 아닙니다. 옮겨 적은 방법이 점수·반영 비율과 이어지는지는 "반영 비율과 자기 진단" 탭에서 봅니다.</p>`,
  });
}

/** 메모 글에서 주제에 맞은 낱말을 표시한다(글은 escape해서 넣는다) */
function marked(note, ids) {
  const ranges = [];
  MEMO_THEMES.filter((t) => ids.includes(t.id)).forEach((t) => { for (const m of String(note).matchAll(t.re)) ranges.push([m.index, m.index + m[0].length]); });
  ranges.sort((x, y) => x[0] - y[0]);
  const merged = ranges.reduce((acc, r) => {
    const last = acc.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else acc.push([...r]);
    return acc;
  }, []);
  let at = 0;
  let html = '';
  merged.forEach(([from, to]) => {
    html += `${escapeHtml(note.slice(at, from))}<mark class="memo-mark">${escapeHtml(note.slice(from, to))}</mark>`;
    at = to;
  });
  return html + escapeHtml(note.slice(at));
}

const themeChips = (ids) => ids.map((id) => `<span class="tag">${escapeHtml(MEMO_THEMES.find((t) => t.id === id)?.label ?? id)}</span>`).join(' ');

function memoData(all, view, d) {
  const items = all.filter((i) => view.klass === 'all' || String(Number(i.class)) === view.klass);
  return memoInsights(d, studentRows(unitRows(items, 'r1', () => true)));
}

const diffText = (o) => {
  if (o.diff == null) return '–';
  const range = o.lo == null ? `<span class="dz-sub">학생 적음(${o.na}·${o.nb}명)</span>` : `<span class="dz-sub">${signedNum(o.lo, o.digits)} ~ ${signedNum(o.hi, o.digits)}</span>`;
  return `<b>${signedNum(o.diff, o.digits)}</b>${range}`;
};

function overlookedHtml(m) {
  if (!m.overlooked.length) return '';
  return `<h3 class="grade-sub__title">메모는 없지만 숫자로 특이한 대화 (${m.overlooked.length}개)</h3>
    ${dashTable(['연구 번호', '학생이 보낸 말', '눈여겨볼 점'], m.overlooked.map((x) => ({ head: x.code, cells: [`${x.turns}개`, `<span class="dash-wrap">${escapeHtml(x.reasons.join(' · '))}</span>`] })), '메모가 없지만 특이한 대화').replace(/<th scope="row">(P\d\d)<\/th>/g, '<th scope="row"><a href="#/admin/paper/chats/$1">$1</a></th>')}
    <p class="meta">확인한 대화 가운데 메모가 없는 대화에서, 눈여겨볼 태그가 붙었거나 말이 아주 많거나 한 개뿐이거나(말 ${m.cutoff}개 이상), 대화에 없는 증명을 옮겨 적은 대화입니다. 메모를 남길지 판단하는 참고용입니다.</p>`;
}

function notesCard(d, m) {
  if (!m.n) {
    return dashCard({
      id: 'ch-notes',
      question: '대화 메모에서 읽은 특이점은?',
      answer: d.n ? '대화 메모가 아직 없습니다. 특징이 있는 대화에 메모를 남기면, 그 대화가 숫자로도 다른지와 메모의 주제를 여기서 볼 수 있습니다.' : '',
      note: paperNote('chat', 'notesNote', d, m),
      body: overlookedHtml(m),
    });
  }
  const c = m.compare;
  const top = m.themes[0];
  const pctText = (x) => (x.n ? `${Math.round((x.k / x.n) * 100)}%` : '–');
  const answer = `메모가 있는 대화는 ${m.n}개(전체의 ${Math.round((m.share ?? 0) * 100)}%)입니다. ${top ? `메모에 가장 많이 나온 주제는 「${top.label}」(${top.memos.length}개)입니다. ` : ''}확인한 대화에서 학생 태그가 붙은 비율은 메모가 있는 대화 ${pctText(c.anyTag[0])}(${c.anyTag[0].k}/${c.anyTag[0].n}), 없는 대화 ${pctText(c.anyTag[1])}(${c.anyTag[1].k}/${c.anyTag[1].n})이고, 학생이 보낸 말은 중앙값 ${c.turns[0] ?? '–'}개 대 ${c.turns[1] ?? '–'}개입니다.`;
  const compareRows = [
    { label: '학생 태그가 하나라도 붙음', sub: '확인한 대화', values: { a: c.anyTag[0], b: c.anyTag[1] } },
    ...c.tags.filter((t) => d.tagRows.find((x) => x.id === t.id)?.scope === 'student').map((t) => ({ label: t.label, sub: '확인한 대화', values: { a: t.with, b: t.without } })),
    { label: '31자가 넘는 긴 말을 보냄', sub: '모든 대화', values: { a: c.longMessage[0], b: c.longMessage[1] } },
    ...c.copies.map((o) => ({ label: `옮겨 적은 방법: ${o.label}`, sub: '비교한 증명', values: { a: o.with, b: o.without } })),
  ];
  const cloud = m.words.length ? `<figure class="chart dz"><figcaption class="chart__head"><span class="chart__title">메모에 많이 나온 낱말</span></figcaption>
      <p class="meta">조사를 떼고 흔한 말을 빼고 센 낱말입니다.</p>
      ${m.n >= 3 ? wordCloud({ words: m.words.slice(0, 30), empty: '셀 낱말이 없습니다.' }) : ''}
      <details class="chart-table"><summary>표로 보기</summary>${dashTable(['낱말', '나온 횟수', '나온 메모 수'], m.words.slice(0, 20).map((w) => ({ head: w.word, cells: [`${w.count}번`, `${w.docs}개`] })), '메모의 낱말')}</details></figure>` : '';
  const memoRow = (x) => ({ head: x.code, cells: [`<span class="dash-wrap">${marked(x.note, x.themes)}</span>`, themeChips(x.themes) || '–', `${x.turns}개`, x.tags == null ? '확인 전' : x.tags.length ? escapeHtml(x.tags.join(', ')) : '없음', escapeHtml(x.copy.join(', ') || '–'), x.pct == null ? '–' : `${Math.round(x.pct)}%`, x.improve == null ? '–' : signedNum(x.improve, 1)] });
  return dashCard({
    id: 'ch-notes',
    question: '대화 메모에서 읽은 특이점은?',
    answer,
    note: paperNote('chat', 'notesNote', d, m),
    body: `${m.themes.length ? rateBars({ title: '메모에 많이 나온 주제', note: '메모의 낱말로 찾은 주제(초안)입니다. 한 메모가 여러 주제에 들 수 있어 비율을 더하면 100%를 넘을 수 있습니다.', series: [{ key: 'v', label: '그 주제가 나온 메모', tone: 'a' }], rows: m.themes.map((t) => ({ label: t.label, sub: t.desc, values: { v: { k: t.memos.length, n: m.n } } })) }) : notice('eye', '낱말 규칙으로 찾은 주제가 없습니다', '메모의 낱말이 정해 둔 주제와 맞지 않았습니다. 아래에서 메모를 직접 읽어 보세요.')}
      <div class="open-groups">${m.themes.map((t) => `<details class="ref-card open-group"><summary><span>${escapeHtml(t.label)}</span><span class="num">${t.memos.length}개</span></summary>
        <ul class="open-answers">${t.memos.map((x) => `<li><span class="open-answer__who">${chatLink(x.code)}<span class="meta">말 ${x.turns}개</span></span><span class="open-answer__text">${marked(x.note, [t.id])}</span></li>`).join('')}</ul></details>`).join('')}
        ${m.unthemed.length ? `<details class="ref-card open-group"><summary><span>어느 주제에도 들지 않은 메모</span><span class="num">${m.unthemed.length}개</span></summary>
          <ul class="open-answers">${m.unthemed.map((x) => `<li><span class="open-answer__who">${chatLink(x.code)}<span class="meta">말 ${x.turns}개</span></span><span class="open-answer__text">${escapeHtml(x.note)}</span></li>`).join('')}</ul></details>` : ''}
      </div>
      ${compareRows.some((r) => r.values.a.n + r.values.b.n) ? rateBars({ title: '메모가 있는 대화와 없는 대화는 숫자로도 달랐나?', note: `메모가 있는 대화 ${c.nWith}개(확인한 ${c.doneWith}개), 없는 대화 ${c.nWithout}개(확인한 ${c.doneWithout}개)입니다. 태그와 옮겨 적은 방법은 확인한 대화만 셉니다.`, series: [{ key: 'a', label: '메모가 있는 대화', tone: 'a' }, { key: 'b', label: '메모가 없는 대화', tone: 'b' }], rows: compareRows.filter((r) => r.values.a.n + r.values.b.n) }) : ''}
      ${dashTable(['점수·반영 비율', '메모 있음(평균)', '메모 없음(평균)', '차이 [95% 구간]'], c.outcomes.map((o) => ({ head: o.label, cells: [Number.isFinite(o.mean[0]) ? o.mean[0].toFixed(o.digits) : '–', Number.isFinite(o.mean[1]) ? o.mean[1].toFixed(o.digits) : '–', diffText(o)] })), '메모가 있는 대화와 없는 대화의 점수')}
      ${cloud}
      <details class="disclosure"><summary>메모와 그 대화의 숫자를 나란히 (${m.n}개)</summary>
        ${dashTable(['연구 번호', '메모(맞은 낱말 표시)', '주제', '학생의 말', '태그', '옮겨 적은 방법', '나의 답변 비율', '점수 향상'], m.memos.map(memoRow), '메모와 대화의 숫자').replace(/<th scope="row">(P\d\d)<\/th>/g, '<th scope="row"><a href="#/admin/paper/chats/$1">$1</a></th>')}
        <p class="meta">연구 번호를 누르면 대화 확인 화면으로 갑니다. 반영 비율과 점수 향상은 그 학생의 평균입니다(채점자 1의 점수).</p></details>
      ${overlookedHtml(m)}
      <p class="meta">주제는 메모의 낱말로 찾은 초안이라 "의심 없이"처럼 부정하는 말도 맞은 것으로 셉니다. 표시된 낱말을 보며 메모를 직접 읽고 판단하세요. 메모는 특징이 있는 대화에 남기는 것이어서 메모가 있다는 것 자체가 선택된 결과이고, 대화가 적어 숫자 차이는 크게 흔들립니다.</p>`,
  });
}

function studentsCard(d) {
  return dashCard({
    id: 'ch-students',
    question: '대화 한 개씩 보면?',
    answer: `대화 ${d.n}개입니다. 연구 번호 순서입니다.`,
    note: paperNote('chat', 'studentsNote', d),
    body: `<details class="disclosure"><summary>대화별 표 (${d.n}개)</summary>
      ${dashTable(['연구 번호', '반', '상태', '학생의 말', 'AI의 말', '태그', '옮겨 적은 방법', '메모'], [...d.rows].sort((a, b) => a.code.localeCompare(b.code)).map((r) => ({ head: r.code, cells: [`${r.klass}반`, r.done ? '확인함' : '확인 전', `${r.turns}개`, `${r.aiTurns}개`, r.done && r.tags.size ? escapeHtml([...r.tags].map(tagName).join(', ')) : r.done ? '없음' : '–', escapeHtml([...new Set(r.units.map((u) => u.copy).filter(Boolean))].map(copyName).join(', ') || '–'), r.note ? '있음' : '–'] })), '대화별 요약').replace(/<th scope="row">(P\d\d)<\/th>/g, '<th scope="row"><a href="#/admin/paper/chats/$1">$1</a></th>')}
      <p class="meta">연구 번호를 누르면 대화 확인 화면으로 갑니다.</p></details>`,
  });
}

function terms(d) {
  return [
    { name: '학생이 보낸 말', mean: '대화에서 학생이 쓴 메시지 하나를 한 개로 셉니다. 인사나 "고마워"처럼 짧은 말도 셉니다.', read: '많이 보낸 학생은 AI와 더 많이 오갔다는 뜻이지만, 질문의 질은 태그와 내용으로 봅니다.', here: `중앙값은 ${d.turns.median ?? '–'}개입니다.` },
    { name: '말의 길이', mean: '공백을 뺀 글자 수입니다.', read: '10자 이하는 "증명해 줘"처럼 짧은 요청, 31자 이상은 풀이의 일부를 설명하거나 구체적으로 묻는 말인 경우가 많습니다.', here: d.lengths.median == null ? '' : `학생의 말은 중앙값 ${d.lengths.median}자, AI의 말은 ${d.lengths.aiMedian}자입니다.` },
    { name: '대화 태그', mean: '선생님이 붙인 표시입니다: 학생의 말에 붙이는 "단계를 나눈 질문", "전체 증명 요구", "짧게 해 달라는 요청", "목적과 무관한 사용", "AI 오류 지적", AI의 말에 붙이는 "AI 답에 오류", 대화 전체에 붙이는 "AI 주장에 끌려감".', read: '확인을 끝낸 대화만 셉니다. 한 대화에 여러 태그가 붙을 수 있어 비율을 더하면 100%를 넘을 수 있습니다.', here: '' },
    { name: '증명 단위(대화 × 명제)', mean: '한 대화는 명제 1~3을 모두 다룰 수 있어, 명제마다 다룬 말을 모아 하나로 봅니다.', read: '한 말이 여러 명제를 다루면 명제마다 셉니다.', here: '' },
    { name: '옮겨 적은 방법', mean: '2차시 활동지에 옮겨 적은 증명을 MIZOU 대화의 AI 답과 견주어 선생님이 고른 결과입니다(거의 그대로, 줄여서, 고쳐서, 대화에 없는 증명 등).', read: '여기서는 선택한 방법의 분포와, 그 선택이 글의 겹침과 맞는지만 봅니다.', here: '' },
    { name: 'AI 답과 겹침', mean: '옮겨 적은 증명의 연속한 두 글자 묶음(문자 이름은 무시) 가운데 가장 비슷한 AI 답에도 있는 비율입니다.', read: '높을수록 AI 답과 글이 비슷합니다. 같은 식을 쓰면 높아지므로 베꼈다는 뜻은 아닙니다.', here: '' },
    { name: '대화 메모', mean: '선생님이 대화를 보고 직접 적은 관찰입니다. 보통 특징이 있는 대화에 남깁니다.', read: '메모의 낱말로 주제를 찾은 것은 초안이며, 메모가 있는 대화와 없는 대화의 숫자 차이는 "특징이 있어 메모를 남긴 대화"라는 선택의 결과라 원인을 뜻하지 않습니다.', here: '' },
    { name: '메모는 없지만 특이한 대화', mean: '확인한 대화 가운데 메모가 없는데 눈여겨볼 태그(전체 증명 요구, 짧게 해 달라는 요청, 목적과 무관한 사용, AI 오류 지적, AI 주장에 끌려감)가 붙었거나 말이 아주 많거나 한 개뿐인 대화입니다.', read: '메모를 남길 대화를 놓치지 않았는지 살피는 참고용입니다.', here: '' },
    { name: '확인한 대화', mean: '선생님이 말마다 다룬 명제를 확인하고 태그를 붙인 뒤 "대화 확인 끝내고 다음"을 눌러 끝낸 대화입니다.', read: '확인 전 대화는 태그와 옮겨 적은 방법에서 빠집니다.', here: `${d.done}/${d.n}개를 확인했습니다.` },
  ];
}

const CAUTION = '대화에는 시각과 사용한 AI 모델 기록이 없고, 태그와 옮겨 적은 방법은 선생님이 직접 정한 것입니다. 비교 집단이 없어 AI 때문이라고 단정할 수 없고, 확인한 대화가 적으면 비율이 크게 흔들립니다. 점수·반영 비율과의 관계는 "반영 비율과 자기 진단" 탭에서 봅니다.';

/** AI 대화 분석 탭 */
export function chatSection(all, view) {
  const d = chatData(all, view);
  const m = memoData(all, view, d);
  const title = `<h2 id="pa-chat" class="visually-hidden">AI 대화 분석${view.prop === 'all' ? '' : `, 명제 ${view.prop}`}</h2>`;
  if (!d.n) return `<div class="dash">${title}${toolbar(view)}${notice('eye', '올린 AI 대화가 없습니다', '반 조건을 바꿔 보세요.')}</div>`;
  return `<div class="dash">${title}
    ${toolbar(view)}
    ${hero(d)}
    ${d.done < d.n ? notice('warn', `확인을 끝낸 대화는 ${d.done}개입니다`, '태그와 옮겨 적은 방법은 확인을 끝낸 대화만 셉니다. 나머지를 확인하면 결과가 바뀝니다.') : ''}
    ${highlights(d)}
    ${qualityBox(d)}
    ${jumpBar([['ch-use', '대화의 모습'], ['ch-tags', '태그'], ['ch-ai', 'AI의 오류'], ['ch-copy', '옮겨 적은 방법'], ['ch-notes', '메모에서 읽은 특이점'], ['ch-students', '대화별'], ['ch-terms', '용어 설명']])}
    ${useCard(d)}
    ${tagCard(d)}
    ${aiCard(d)}
    ${copyCard(d)}
    ${notesCard(d, m)}
    ${studentsCard(d)}
    ${notice('eye', '결과를 읽을 때 주의할 점', CAUTION)}
    ${glossary('ch-terms', '용어 설명: 이 숫자들은 무엇을 뜻하나요? (눌러서 열기·접기)', terms(d))}
  </div>`;
}

/** 한눈에 보기의 이 칸 */
export function chatOverviewCard(all, view, href) {
  const head = `<div class="section-head"><h2 id="ov-chat" class="section-title">AI 대화 분석</h2><a class="button button--ghost button--small" href="${href}">자세히 보기</a></div>`;
  const d = chatData(all, { ...view, prop: 'all' });
  if (!d.n) return `<article class="panel an-card an-card--wide" aria-labelledby="ov-chat">${head}<p class="empty-text">올린 AI 대화가 없습니다.</p></article>`;
  const e = d.errors;
  const m = memoData(all, view, d);
  const bits = [
    headline(d),
    d.lengths.n ? `학생의 말은 중앙값 ${d.lengths.median}자로 짧고, ${pc(d.lengths.bins[0] / d.lengths.n)}가 10자 이하입니다.` : '',
    d.done ? `확인한 대화 ${d.done}개 중 학생 태그가 붙은 대화는 ${share(d.anyTag, d.done)}입니다.` : '선생님이 확인을 끝낸 대화가 아직 없습니다.',
    e.err ? `AI 답에 오류가 있다고 본 명제 ${e.err}개 중 학생이 짚은 것은 ${share(e.pointed.err.k, e.pointed.err.n)}입니다.` : '',
    m.n ? `선생님의 메모가 있는 대화 ${m.n}개${m.themes[0] ? `에서 가장 많이 나온 주제는 「${m.themes[0].label}」(${m.themes[0].memos.length}개)` : ''}입니다.` : '',
  ].filter(Boolean).join(' ');
  const tags = d.tagRows.filter((t) => t.chats).sort((a, b) => b.chats - a.chats).slice(0, 5);
  return `<article class="panel an-card an-card--wide" aria-labelledby="ov-chat">${head}
    <p class="dash-card__answer">${escapeHtml(bits)}</p>
    ${explainFold(paperNote('chat', 'chatOverviewNote'), '이 칸 풀어 읽기: 무엇을 보여 주나요?')}
    <div class="ov-survey ov-score">
      <div class="dash-hero__main"><span class="dash-hero__eyebrow">학생 한 명이 보낸 말 (중앙값)</span>
        <span class="dash-hero__value"><span>${d.turns.median ?? '–'}개</span></span>
        <p class="meta">대화 ${d.n}개 중 ${d.done}개 확인. 학생이 보낸 말 ${d.turns.total}개.</p></div>
      ${tags.length ? rateBars({ title: '태그가 붙은 대화의 비율', series: [{ key: 'v', label: '태그가 붙은 대화', tone: 'a' }], rows: tags.map((t) => ({ label: t.label, values: { v: { k: t.chats, n: d.done } } })) }) : '<p class="empty-text">확인한 대화에 붙은 태그가 아직 없습니다.</p>'}
    </div>
  </article>`;
}

const csvValue = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : '') : v ?? '');
/** 결과표: 묶은 값만 */
export function chatCsv(all, view) {
  const d = chatData(all, view);
  const head = ['구분', '이름', '값 1', '값 2', '값 3', '설명'];
  const rows = [
    ['대화', '전체', d.n, d.done, d.turns.total, '값 1~3: 대화 수, 확인한 대화 수, 학생이 보낸 말 합계'],
    ['학생의 말 수', '대화당', d.turns.median, d.turns.mean, d.turns.max, '값 1~3: 중앙값, 평균, 최댓값'],
    ['학생의 말 길이(자)', '전체', d.lengths.median, d.lengths.aiMedian, d.lengths.longest, '값 1~3: 학생의 말 중앙값, AI의 말 중앙값, 학생의 가장 긴 말'],
    ...MESSAGE_LENGTH_BINS.map((b, i) => ['학생의 말 길이 분포', b.label, d.lengths.bins[i], '', '', '값 1: 학생이 보낸 말의 수']),
    ...d.tagRows.map((t) => ['태그', t.label, t.chats, t.units, t.messages, '값 1~3: 붙은 대화 수(확인한 대화), 붙은 증명 수, 붙은 말 수(학생 태그만)']),
    ...d.copy.map((c) => ['옮겨 적은 방법', c.label, c.n, c.match, c.length, '값 1~3: 증명 수, AI 답과 겹침 평균, 길이 비']),
    ['AI 답의 오류', '전체', d.errors.units, d.errors.err, d.errors.pointed.err.k, '값 1~3: 명제 수, 오류가 있다고 본 명제 수, 그중 학생이 짚은 명제 수'],
  ];
  return toCsv([head, ...rows.map((r) => head.map((_, i) => csvValue(r[i])))]);
}
/** 대화별: 연구 번호만(메모 글 포함) */
export function chatStudentsCsv(all, view) {
  const d = chatData(all, view);
  const head = ['연구 번호', '반', '대화 확인', '학생의 말', 'AI의 말', '학생의 말 길이 중앙값', '태그', '옮겨 적은 방법', '메모'];
  const med = (l) => (l.length ? [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) / 2)] : '');
  return toCsv([head, ...[...d.rows].sort((a, b) => a.code.localeCompare(b.code)).map((r) => [r.code, r.klass, r.done ? 'Y' : 'N', r.turns, r.aiTurns, med(r.studentLens), r.done ? [...r.tags].map(tagName).join('; ') : '', r.done ? r.units.map((u) => (u.copy ? `명제 ${u.prop}: ${copyName(u.copy)}` : '')).filter(Boolean).join('; ') : '', r.note].map(csvValue))]);
}
