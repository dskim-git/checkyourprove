// 연구 분석 > 서술 답 (2026-12-06 개편)과 "한눈에 보기"의 이 칸.
// 묶기·고치기(services/paperOpen.js)는 그대로이고, 길이·점수·반영 비율·반별 차이는 services/paperOpenStats.js가 계산한다.
// AI에는 사용자가 "AI로 묶기"를 눌렀을 때만 답 글과 명제 번호를 보낸다(연구 번호·반·손글씨는 보내지 않음). 이 화면의 분석은 저장하거나 보내지 않는다.

import { PAPER_OPEN, PAPER_SOURCES } from '../../data/paperStudy.js';
import { groupOf, openSummary } from '../../services/paperOpen.js';
import { byClass, compareQuestions, confirmedCompare, LENGTH_BINS, outcomes } from '../../services/paperOpenStats.js';
import { isConfirmed, paperItems, paperSaveState } from '../../state/paperStore.js';
import { wordCloud } from '../../ui/charts.js';
import { notice } from '../../ui/components.js';
import { choiceChips, dashCard, dashTable, explainFold, findings, forest, glossary, jumpBar, percentText, rateBars, signedNum, stackedBars, stageDots } from '../../ui/dashboard.js';
import { escapeHtml } from '../../ui/dom.js';
import { paperNote } from './paperNotes.js';
import { reviewHref, SAVE_TEXT } from './paperParts.js';

const n1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–');
const s1 = (v) => (Number.isFinite(v) ? signedNum(v, 1) : '–');
const pc = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : '–');
const share = (n, d) => (d ? `${Math.round((n / d) * 100)}%` : '–');
const propText = (byProp) => [1, 2, 3].map((p) => `명제 ${p} ${byProp[p]}`).join(', ');
const LENGTH_LEVELS = LENGTH_BINS.map((b) => ({ label: b.label, mark: '', tone: b.tone }));

const answerLine = (a, coding, groups, edit) => `<li${a.none ? ' class="is-none"' : ''}>
    <span class="open-answer__who"><a href="${reviewHref(a.id)}">${escapeHtml(a.code)}</a><span class="meta">명제 ${a.prop}</span>${isConfirmed(a.id) ? '' : '<span class="tag">확인 전</span>'}</span>
    <span class="open-answer__text">${escapeHtml(a.text)}</span>
    ${edit ? `<label class="visually-hidden" for="mv-${escapeHtml(a.id)}">${escapeHtml(a.code)} 명제 ${a.prop} 답의 묶음</label>
      <select class="field__select open-answer__move" id="mv-${escapeHtml(a.id)}" data-move="${escapeHtml(a.id)}">
        <option value="">묶지 않음</option>${groups.map((g) => `<option value="${escapeHtml(g.id)}"${groupOf(coding, a) === g.id ? ' selected' : ''}>${escapeHtml(g.label)}</option>`).join('')}
      </select>` : ''}
  </li>`;

// ── 위쪽 ──
function toolbar(view) {
  return `<div class="dash-toolbar dash-toolbar--start">
      ${choiceChips({ name: 'openQ', legend: '질문', value: view.openQ, options: PAPER_OPEN.map((o) => ({ id: o.id, label: o.label })) })}
    </div>
    <div class="dash-toolbar dash-toolbar--start">
      ${choiceChips({ name: 'prop', legend: '명제', value: String(view.prop), options: [['all', '1~3 모두'], ['1', '명제 1'], ['2', '명제 2'], ['3', '명제 3']].map(([id, label]) => ({ id, label })) })}
      ${choiceChips({ name: 'klass', legend: '반', value: view.klass, options: [['all', '전체'], ['9', '9반'], ['10', '10반']].map(([id, label]) => ({ id, label })) })}
      ${choiceChips({ name: 'source', legend: '점수 출처', value: view.source, options: PAPER_SOURCES.map((x) => ({ id: x.id, label: x.label })) })}
    </div>
    <div class="dash-toolbar">
      <label class="check"><input type="checkbox" name="confirmed"${view.confirmed ? ' checked' : ''}><span>확인한 답만 쓰기 <span class="meta">고친 판독과 확인한 답만 셉니다. 점수는 늘 채점을 끝낸 것만 씁니다.</span></span></label>
      <div class="actions actions--start"><button type="button" class="button button--ghost button--small" data-jump="op-terms">용어 설명 보기</button></div>
    </div>`;
}

function tools(s, view, run) {
  const { coding } = s;
  const written = s.answers.length;
  const pending = run.step != null;
  return `<div class="actions actions--start open-tools">
      ${coding?.groups?.length ? `
        ${s.loose.length ? `<button type="button" class="button button--secondary button--small" data-action="open-rest"${pending ? ' disabled' : ''}>묶지 않은 답 ${s.loose.length}개 AI로 나누기</button>` : ''}
        <button type="button" class="button button--ghost button--small" data-action="open-edit" aria-pressed="${view.openEdit}">${view.openEdit ? '고치기 끝내기' : '묶음 고치기'}</button>
        <button type="button" class="button button--ghost button--small" data-action="open-again"${pending ? ' disabled' : ''}>처음부터 다시 묶기</button>
        <button type="button" class="button button--ghost button--small" data-action="open-csv">묶음 CSV 내려받기</button>`
        : `<button type="button" class="button button--primary button--small" data-action="open-new"${pending || !written ? ' disabled' : ''}>AI로 비슷한 답 묶기</button>`}
      <span class="meta" role="status" data-open-step>${pending ? escapeHtml(run.step) : escapeHtml(SAVE_TEXT[paperSaveState()])}</span>
    </div>
    ${run.error ? `<p class="field__error" role="alert">${escapeHtml(run.error)}</p>` : ''}`;
}

const contentOf = (s) => s.answers.filter((a) => !a.none);
function hero(s, row) {
  const ranked = [...s.groups].sort((a, b) => b.count - a.count);
  const written = s.answers.length;
  const top = ranked[0]?.count ? ranked[0] : null;
  const title = row.grouped
    ? `${s.q.label}: 답 ${written}개를 비슷한 뜻끼리 ${s.groups.length}개 묶음으로 나눴습니다.`
    : `${s.q.label}: ${s.asked}개 중 ${written}개에 답이 있고, 내용이 있는 답은 ${row.content}개입니다.`;
  const chips = [
    ['답이 있는 활동지', `${written}개`, `${s.asked}개 중`],
    ['내용이 있는 답', `${row.content}개`, `"없음"·"모름" ${s.none}개 제외 · 중앙값 ${row.median == null ? '–' : `${row.median}자`}`],
    ['묶음', row.grouped ? `${s.groups.length}개` : '아직 없음', row.grouped ? (s.coding?.ai?.fallback ? '낱말 규칙으로 묶음' : s.coding?.ai?.model ? `AI ${s.coding.ai.model}` : '직접 만듦') : '"AI로 비슷한 답 묶기"를 누르세요'],
    ['아직 묶지 않은 답', row.grouped ? `${s.loose.length}개` : '–', s.changed ? `묶은 뒤 글을 고친 답 ${s.changed}개 포함` : ''],
  ];
  return `<section class="panel dash-hero" aria-labelledby="op-hero">
    <h2 id="op-hero" class="dash-hero__title">${escapeHtml(title)}</h2>
    <div class="dash-hero__body"><div class="dash-hero__main"><span class="dash-hero__eyebrow">${top ? '가장 많은 묶음' : '내용이 있는 답'}</span>
        <span class="dash-hero__value">${top ? `<span>${escapeHtml(top.label)}</span>` : `<span>${pc((row.contentShare ?? NaN) * 100)}</span>`}</span>
        <span class="dash-hero__eyebrow">${top ? `${top.count}개 (${share(top.count, written)})` : `답이 있는 활동지 ${written}개 중`}</span></div>
      <dl class="dash-hero__chips">${chips.map(([k, v, sub]) => `<div><dt>${escapeHtml(k)}</dt><dd><b>${escapeHtml(v)}</b><span>${escapeHtml(sub)}</span></dd></div>`).join('')}</dl>
    </div>
    <p class="dash-hero__why">묶음은 AI가 만든 초안을 연구자가 확인하는 것이며, 묶음 이름을 보고서에 쓰기 전에 답을 읽고 고쳐 주세요.</p>
  </section>`;
}

function highlights(s, row) {
  const ranked = [...s.groups].sort((a, b) => b.count - a.count);
  const written = s.answers.length;
  const word = s.words[0];
  const list = row.grouped
    ? [
      { kicker: '가장 많은 묶음', value: ranked[0]?.count ? share(ranked[0].count, written) : '–', text: ranked[0]?.count ? `${ranked[0].label} · ${ranked[0].count}개` : '', tone: 'info' },
      { kicker: '두 번째로 많은 묶음', value: ranked[1]?.count ? share(ranked[1].count, written) : '–', text: ranked[1]?.count ? `${ranked[1].label} · ${ranked[1].count}개` : '', tone: 'info' },
    ]
    : [{ kicker: '내용이 있는 답', value: percentText(row.contentShare), text: `답 ${written}개 중 ${row.content}개`, tone: 'info' }, { kicker: '"없음"·"모름"', value: percentText(written ? s.none / written : null), text: `${s.none}개`, tone: s.none / (written || 1) > 0.5 ? 'weak' : 'info' }];
  list.push(
    row.grouped ? { kicker: '"없음"·"모름"이라고 한 답', value: percentText(written ? s.none / written : null), text: `${s.none}개. 쓸 내용이 없다는 답입니다.`, tone: s.none / (written || 1) > 0.5 ? 'weak' : 'info' } : { kicker: '쓴 답의 길이 (중앙값)', value: row.median == null ? '–' : `${row.median}자`, text: '내용이 있는 답의 글자 수(공백 뺌)', tone: 'info' },
    { kicker: '가장 많이 나온 낱말', value: word ? word.word : '–', text: word ? `${word.count}번, 답 ${word.docs}개에 나옴` : '셀 낱말이 없습니다.', tone: 'info' },
  );
  return findings(list);
}

// ── 질문 카드 ──
function answersCard(s, row, view, run) {
  const written = s.answers.length;
  const ranked = [...s.groups].sort((a, b) => b.count - a.count);
  const coded = written - s.loose.length;
  const answer = row.grouped
    ? `${ranked[0]?.count ? `가장 많은 묶음은 「${ranked[0].label}」(${ranked[0].count}개, ${share(ranked[0].count, written)})${ranked[1]?.count ? `, 다음은 「${ranked[1].label}」(${ranked[1].count}개)` : ''}입니다. ` : ''}"없음"·"모름"은 ${s.none}개(${share(s.none, written)})입니다.`
    : `${written ? `답 ${written}개 중 "없음"·"모름"이 ${s.none}개(${share(s.none, written)})이고 내용이 있는 답은 ${row.content}개입니다. 아래 단추로 AI가 비슷한 답끼리 묶게 할 수 있습니다.` : '이 조건에 답이 없습니다.'}`;
  const cloud = `<figure class="chart dz">
      <figcaption class="chart__head"><span class="chart__title">많이 나온 낱말</span></figcaption>
      <p class="meta">조사를 떼고 흔한 말을 빼고 센 낱말입니다. "없음"·"모름" 답은 뺐습니다. 낱말에 마우스를 올리면 횟수가 보입니다.</p>
      ${wordCloud({ words: s.words.slice(0, 35), empty: '셀 낱말이 없습니다.' })}
      ${s.words.length ? `<details class="chart-table"><summary>표로 보기</summary>${dashTable(['낱말', '나온 횟수', '나온 답 수'], s.words.slice(0, 20).map((w) => ({ head: w.word, cells: [`${w.count}번`, `${w.docs}개`] })), '낱말 빈도')}</details>` : ''}
    </figure>`;
  const ai = s.coding?.ai;
  return dashCard({
    id: 'op-answers',
    question: '학생들은 어떻게 답했나?',
    answer,
    note: paperNote('open', 'answersNote', s, row),
    body: `${tools(s, view, run)}
      ${row.grouped ? '' : notice('eye', '아직 비슷한 답끼리 묶지 않았습니다', '누르면 AI(관리자 설정의 교사 보조용 모델)가 이 질문의 답을 읽고 묶음(3~8개)을 정한 뒤 답마다 묶음을 고릅니다. 답 글과 명제 번호만 보내고 연구 번호와 반, 손글씨 그림은 보내지 않습니다. 묶은 뒤 묶음 이름과 각 답의 묶음을 직접 고칠 수 있습니다.')}
      ${ai?.fallback ? notice('warn', 'AI를 쓰지 못해 낱말 규칙으로 묶었습니다', '같은 낱말이 들어 있는지로만 묶어 뜻을 정확히 가르지 못합니다. AI 설정을 확인하고 "처음부터 다시 묶기"를 누르거나 묶음을 직접 고쳐 주세요.') : ''}
      ${row.grouped ? rateBars({ title: `묶음별 답의 비율 (답 ${written}개 중 ${coded}개를 묶음)`, note: '묶음은 두 반과 명제 1~3의 답을 함께 정했고, 위 조건은 셀 때만 씁니다.', series: [{ key: 'v', label: '답의 비율', tone: 'a' }], rows: ranked.map((g) => ({ label: g.label, sub: [g.desc, view.prop === 'all' ? propText(g.byProp) : ''].filter(Boolean).join(' · '), values: { v: { k: g.count, n: written } } })) }) : ''}
      ${cloud}
      ${row.grouped && view.prop === 'all' ? dashTable(['묶음', '명제 1', '명제 2', '명제 3', '모두', '비율'], s.groups.map((g) => ({ head: g.label, cells: [String(g.byProp[1]), String(g.byProp[2]), String(g.byProp[3]), String(g.count), share(g.count, written)] })), '묶음별 명제별 답 수') : ''}
      <p class="meta">비율은 답이 있는 활동지 ${written}개에 대한 비율입니다. 한 학생이 명제 3개에 답했으므로 같은 학생이 여러 번 셀 수 있습니다. 연구 번호를 누르면 손글씨 원본을 봅니다.</p>`,
  });
}

function compareCard(rows, view) {
  const best = [...rows].sort((a, b) => (b.contentShare ?? -1) - (a.contentShare ?? -1))[0];
  const worst = [...rows].sort((a, b) => (a.contentShare ?? 2) - (b.contentShare ?? 2))[0];
  const answer = `내용을 쓴 답의 비율은 ${rows.map((r) => `${r.q.label} ${percentText(r.contentShare)}`).join(', ')}입니다. 가장 많이 쓴 질문은 "${best.q.label}", 가장 적게 쓴 질문은 "${worst.q.label}"입니다.`;
  return dashCard({
    id: 'op-compare',
    question: '네 가지 서술 질문을 나란히 보면?',
    answer,
    note: paperNote('open', 'compareNote', rows),
    body: `${rateBars({ title: '답한 활동지 중 내용을 쓴 답의 비율', note: '"없음"·"모름" 같은 답은 내용이 없는 것으로 셉니다.', series: [{ key: 'v', label: '내용을 쓴 답', tone: 'a' }], rows: rows.map((r) => ({ label: r.q.label, sub: `답 ${r.written}개 · ${r.grouped ? `묶음 ${r.groups}개` : '아직 묶지 않음'}`, strong: r.id === view.openQ, values: { v: { k: r.content, n: r.written } } })) })}
      ${stackedBars({ title: '내용을 쓴 답의 길이(%)', note: '글자 수는 공백을 뺀 것이고, 오른쪽은 중앙값입니다.', levels: LENGTH_LEVELS, wide: true, groups: [{ label: '질문', rows: rows.map((r) => ({ label: r.q.label, shares: r.bins.map((k) => (r.content ? k / r.content : 0)), counts: r.bins, value: r.median == null ? '–' : `${r.median}자`, sub: `${r.content}개` })) }] })}
      ${dashTable(['질문', '답한 수', '내용을 쓴 답', '"없음"·"모름"', '묶음', '가장 많은 묶음'], rows.map((r) => ({ head: r.q.label, strong: r.id === view.openQ, cells: [`${r.written}개`, `${r.content}개 (${share(r.content, r.written)})`, `${r.none}개`, r.grouped ? `${r.groups}개` : '–', r.top ? `${escapeHtml(r.top.label)} ${r.top.count}개` : '–'] })), '서술 질문 비교')}
      <p class="meta">"막힌 지점"에서 "없음"이 많다는 것은 막힌 곳이 없었거나, 막힌 곳을 말로 쓰지 못했다는 뜻일 수 있습니다.</p>`,
  });
}

function outcomeCard(s, o, view) {
  const rows = [
    { label: '내용을 쓴 답', sub: `증명 ${o.content.graded}개 채점`, values: o.content.v, n: o.content },
    { label: '"없음"·"모름"', sub: `증명 ${o.none.graded}개 채점`, values: o.none.v, n: o.none },
    ...o.groups.filter((g) => g.graded).map((g) => ({ label: g.label, sub: `증명 ${g.graded}개 채점`, values: g.v, n: g })),
  ].filter((r) => r.n.graded);
  const forestRows = o.diffs.filter((d) => d.lo != null).map((d) => ({ label: d.label, sub: `내용 ${d.na}개 · 없음 ${d.nb}개`, value: d.diff, lo: d.lo, hi: d.hi, clear: d.lo > 0 || d.hi < 0 }));
  const found = o.diffs.filter((d) => d.lo != null && (d.lo > 0 || d.hi < 0));
  const answer = !o.content.graded && !o.none.graded ? '이 질문에 답했고 세 차시를 모두 채점한 증명이 아직 없습니다.'
    : found.length ? `내용을 쓴 답과 "없음"·"모름" 답의 차이가 분명한 것: ${found.map((d) => `${d.label}(${signedNum(d.diff, d.digits)}${d.unit})`).join(', ')}.` : '내용을 쓴 답과 "없음"·"모름" 답 사이에 점수나 반영 비율의 분명한 차이를 찾지 못했습니다(학생이 적은 쪽은 비교하지 않았습니다).';
  return dashCard({
    id: 'op-outcome',
    question: '답에 따라 점수와 반영 비율이 달랐나?',
    answer,
    note: paperNote('open', 'outcomeNote', s, o),
    body: `${rows.length ? stageDots({ title: '답의 종류별 평균 점수', note: '세 차시를 모두 채점한 증명만 평균했습니다. 증명(학생 × 명제) 단위라 같은 학생이 여러 번 들어갈 수 있습니다.', rows: rows.map((r) => ({ label: r.label, sub: r.sub, values: r.values })), high: 10 }) : ''}
      ${forestRows.length ? forest({ title: '내용을 쓴 답 − "없음"·"모름" 답의 차이와 95% 구간', note: '양쪽 증명이 3개 이상인 결과만 그립니다. 탐색 분석이며 원인을 뜻하지 않습니다.', rows: forestRows, digits: 1, left: '← 없음 쪽이 높음', right: '내용 쪽이 높음 →', zeroName: '차이 없음' }) : ''}
      ${dashTable(['답의 종류', '답 수', '채점한 증명', '1차시', 'AI', '최종', '점수 향상', '나의 답변 비율', `${s.q.stage}차시 확신`], [{ label: '내용을 쓴 답', n: o.content }, { label: '"없음"·"모름"', n: o.none }, ...o.groups.map((g) => ({ label: g.label, n: g }))].map((r) => ({ head: r.label, cells: [`${r.n.n}개`, `${r.n.graded}개`, n1(r.n.v[1]), n1(r.n.v[2]), n1(r.n.v[3]), s1(r.n.improve), pc(r.n.pct), n1(r.n.conf)] })), '답의 종류별 결과')}
      <p class="meta">묶음별 값은 증명 수가 적으면 크게 흔들립니다. 점수 출처는 지금 고른 것(${escapeHtml(PAPER_SOURCES.find((x) => x.id === view.source).label)})입니다.</p>`,
  });
}

function classCard(s, row) {
  const c = byClass(s);
  const rows = [{ label: '내용을 쓴 답', values: { c9: { n: c.totals[0], k: c.content[0].k }, c10: { n: c.totals[1], k: c.content[1].k } } },
    ...c.groups.map((g) => ({ label: g.label, values: { c9: { n: c.totals[0], k: g.counts[0] }, c10: { n: c.totals[1], k: g.counts[1] } } }))];
  const answer = c.totals[0] && c.totals[1]
    ? `내용을 쓴 답은 9반 ${share(c.content[0].k, c.totals[0])}, 10반 ${share(c.content[1].k, c.totals[1])}입니다.${row.grouped ? ' 묶음마다 두 반의 비율이 얼마나 다른지 아래에서 볼 수 있습니다.' : ''}`
    : '두 반 모두 답이 있어야 비교할 수 있습니다.';
  return dashCard({
    id: 'op-class',
    question: '9반과 10반은 다르게 답했나?',
    answer,
    note: paperNote('open', 'classNote', s, row, c),
    body: c.totals[0] && c.totals[1] ? `${rateBars({ title: '그 반의 답 가운데 비율', note: '반마다 답이 적어 작은 차이는 우연일 수 있습니다. 위의 반 조건과 상관없이 두 반을 모두 씁니다.', series: [{ key: 'c9', label: '9반', tone: 'a' }, { key: 'c10', label: '10반', tone: 'b' }], rows })}` : '',
  });
}

function listCard(s, whole, view) {
  const { coding, groups } = s;
  const written = s.answers.length;
  if (!coding?.groups?.length) return '';
  const groupBlock = (g) => {
    const body = `${g.desc && !view.openEdit ? `<p class="meta">${escapeHtml(g.desc)}</p>` : ''}
      ${g.list.length ? `<ul class="open-answers">${g.list.map((a) => answerLine(a, coding, groups, view.openEdit)).join('')}</ul>` : '<p class="empty-text">이 조건에 맞는 답이 없습니다.</p>'}`;
    if (!view.openEdit) return `<details class="ref-card open-group"><summary><span>${escapeHtml(g.label)}</span><span class="num">${g.count}개 (${share(g.count, written)})</span></summary>${body}</details>`;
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
  return dashCard({
    id: 'op-list',
    question: '묶음마다 어떤 답이 들어 있나? 읽고 고치기',
    note: paperNote('open', 'listNote', s),
    answer: `${groups.length}개 묶음의 답을 읽어 보고, 맞지 않으면 "묶음 고치기"로 이름과 답의 묶음을 바꿉니다.${s.loose.length ? ` 아직 묶지 않은 답이 ${s.loose.length}개 있습니다.` : ''}`,
    body: `${view.openEdit ? '<p class="meta">답 옆에서 묶음을 고르면 바로 저장합니다. 묶음 이름과 설명은 칸을 벗어나면 저장합니다.</p>' : ''}
      <div class="open-groups">${groups.map(groupBlock).join('')}
        ${s.loose.length ? `<section class="open-group is-loose" aria-label="아직 묶지 않은 답"><h4 class="open-group__title">아직 묶지 않은 답 (${s.loose.length})</h4>
          <ul class="open-answers">${s.loose.map((a) => answerLine(a, coding, groups, view.openEdit)).join('')}</ul></section>` : ''}
        ${view.openEdit ? '<form class="open-add" data-group-add><label class="field__label" for="g-new">새 묶음</label><input class="field__input" id="g-new" name="gnew" maxlength="40" placeholder="묶음 이름"><button type="submit" class="button button--secondary button--small">묶음 더하기</button></form>' : ''}
      </div>`,
  });
}

function robustCard(cmp, view) {
  const answer = `확인한 답만 쓰면 답은 ${cmp.nAll}개에서 ${cmp.nConfirmed}개가 됩니다. "없음"·"모름"의 비율은 ${percentText(cmp.noneConfirmed)}(모두 쓰면 ${percentText(cmp.noneAll)})입니다.`;
  return dashCard({
    id: 'op-robust',
    question: '확인한 답만 써도 같은 결과인가?',
    answer,
    note: paperNote('open', 'robustNote', cmp, view),
    body: `${cmp.rows.length ? dashTable(['묶음', '모든 답', '확인한 답만'], cmp.rows.map((r) => ({ head: r.label, cells: [`${r.nAll}개 (${percentText(r.all)})`, `${r.nConfirmed}개 (${percentText(r.confirmed)})`] })), '확인 여부에 따른 묶음별 비율') : ''}
      <p class="meta">확인하지 않은 판독에는 읽기 오류가 있을 수 있어, 확인한 답이 적으면 비율이 크게 달라집니다. 이 칸은 반·명제 조건을 따르고 묶음은 그대로입니다.</p>`,
  });
}

function terms(s, row) {
  return [
    { name: '서술 답', mean: '활동지에서 학생이 글로 쓴 답입니다: 1차시 막힌 지점, 2차시 AI 답변의 특징, 3차시 AI 증명에서 보완할 점, 3차시 AI의 답변 중 도움이 된 점.', read: '손글씨를 AI가 읽은 글이라 판독 오류가 있을 수 있어, 연구 번호를 눌러 원본을 확인합니다.', here: '' },
    { name: '내용이 있는 답', mean: '"없음", "모름", "찾지 못했다"처럼 쓸 내용이 없다는 답을 뺀 답입니다.', read: '내용이 없다는 답이 많으면 그 질문이 어렵거나 학생이 쓸 말이 없었다는 뜻일 수 있습니다.', here: `이 질문은 답 ${s.answers.length}개 중 ${row.content}개(${percentText(row.contentShare)})입니다.` },
    { name: '묶음', mean: 'AI가 비슷한 뜻의 답끼리 묶은 초안입니다. 묶음 이름과 각 답의 묶음은 연구자가 고칠 수 있습니다.', read: '보고서에 묶음 이름을 쓰기 전에 답을 읽어 확인합니다. AI를 쓰지 못하면 같은 낱말이 들어 있는지로만 묶습니다.', here: row.grouped ? `${s.groups.length}개 묶음입니다.` : '' },
    { name: '많이 나온 낱말과 워드클라우드', mean: '조사를 떼고 흔한 말을 빼고 센 낱말로, 많이 나올수록 크고 진하게 보입니다.', read: '크기만으로 비교하기 어려우니 표로 보기의 횟수와 함께 봅니다.', here: '' },
    { name: '중앙값과 글자 수', mean: '내용이 있는 답을 글자 수(공백 뺌) 순서로 세웠을 때 가운데 값입니다.', read: '짧은 답이 대부분이면 한 낱말 답이 많다는 뜻입니다.', here: row.median == null ? '' : `이 질문의 중앙값은 ${row.median}자입니다.` },
    { name: '차이와 95% 구간', mean: '내용을 쓴 답과 "없음"·"모름" 답의 평균 차이이고, 구간은 각 집단에서 증명을 다시 뽑아 구했습니다(부트스트랩).', read: '구간이 0을 지나지 않으면 차이의 방향을 어느 정도 믿을 수 있습니다. 증명이 3개보다 적은 쪽이 있으면 구하지 않습니다. 원인을 뜻하지 않는 탐색 분석입니다.', here: '' },
    { name: '확인한 답', mean: '선생님이 활동지에서 답을 확인했거나 직접 고친 답입니다.', read: '"확인한 답만 쓰기"를 켜면 이 답만 셉니다.', here: '' },
  ];
}

const CAUTION = '서술 답은 AI가 읽은 손글씨이고, 묶음은 AI가 만든 초안을 연구자가 고치는 것입니다. 답의 종류별 점수와 반영 비율 차이는 증명 단위의 탐색 분석이며 원인을 뜻하지 않고, 학생이 적으면 크게 흔들립니다. 보고서에는 묶음 이름과 답을 직접 확인한 뒤 쓰세요.';

/** 서술 답 탭. all: 모든 항목, view: { klass, prop, source, confirmed, openQ, openEdit }, run: AI 묶기 진행 상태 */
export function openSection(all, view, run, usable) {
  const klassItems = all.filter((i) => view.klass === 'all' || String(Number(i.class)) === view.klass);
  const items = klassItems.filter((i) => usable(i.id));
  const s = openSummary(items, view.openQ, view.prop);
  const whole = openSummary(paperItems(), view.openQ); // 지울 수 있는 빈 묶음은 조건과 상관없이 판단한다
  const rows = compareQuestions(items, view.prop);
  const row = rows.find((r) => r.id === view.openQ);
  const o = outcomes(s, klassItems.filter((i) => view.prop === 'all' || i.prop === view.prop), view.source, usable);
  const cmp = confirmedCompare(openSummary(klassItems, view.openQ, view.prop), s);
  const jumps = [['op-answers', '답의 모습'], ['op-compare', '네 질문 비교'], ['op-outcome', '점수와의 관계'], ['op-class', '반별'], ...(row.grouped ? [['op-list', '묶음별 답']] : []), ['op-robust', '결과 확인'], ['op-terms', '용어 설명']];
  return `<div class="dash">
    <h2 id="pa-open" class="visually-hidden">${escapeHtml(s.q.label)}</h2>
    ${toolbar(view)}
    ${hero(s, row)}
    ${highlights(s, row)}
    ${jumpBar(jumps)}
    ${answersCard(s, row, view, run)}
    ${compareCard(rows, view)}
    ${outcomeCard(s, o, view)}
    ${classCard(s, row)}
    ${listCard(s, whole, view)}
    ${robustCard(cmp, view)}
    ${notice('eye', '결과를 읽을 때 주의할 점', CAUTION)}
    ${glossary('op-terms', '용어 설명: 이 숫자들은 무엇을 뜻하나요? (눌러서 열기·접기)', terms(s, row))}
  </div>`;
}

/** 한눈에 보기의 이 칸: 질문 네 개의 요약. 조건(반·확인한 답만)을 따른다 */
export function openOverviewCard(all, view, usable, href) {
  const head = `<div class="section-head"><h2 id="ov-open" class="section-title">서술 답</h2><a class="button button--ghost button--small" href="${href}">자세히 보기</a></div>`;
  const items = all.filter((i) => (view.klass === 'all' || String(Number(i.class)) === view.klass) && usable(i.id));
  const rows = compareQuestions(items, 'all');
  const coded = rows.filter((r) => r.grouped).length;
  const top = rows.map((r) => (r.top ? `${r.q.label.replace(/^\d차시 /, '')} 「${r.top.label}」 ${share(r.top.count, r.written)}` : null)).filter(Boolean);
  return `<article class="panel an-card" aria-labelledby="ov-open">${head}
    <p class="dash-card__answer">${escapeHtml(`내용을 쓴 답의 비율은 ${rows.map((r) => `${r.q.label.replace(/^\d차시 /, '')} ${percentText(r.contentShare)}`).join(', ')}입니다. ${coded ? `묶은 질문 ${coded}개의 가장 많은 묶음: ${top.join(' / ')}.` : '아직 비슷한 답끼리 묶은 질문이 없습니다.'}`)}</p>
    ${explainFold(paperNote('open', 'openOverviewNote'), '이 칸 풀어 읽기: 무엇을 보여 주나요?')}
    <ul class="an-open-list">${rows.map((r) => `<li><span>${escapeHtml(r.q.label)}</span><span class="meta">답 ${r.written}개, 내용을 쓴 답 ${r.content}개(${share(r.content, r.written)})${r.top ? `, 가장 많은 묶음 "${escapeHtml(r.top.label)}" ${r.top.count}개 (${share(r.top.count, r.written)})` : r.grouped ? '' : ', 아직 묶지 않음'}</span></li>`).join('')}</ul>
  </article>`;
}

