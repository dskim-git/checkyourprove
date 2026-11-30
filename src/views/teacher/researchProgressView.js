// 연구 진행 현황 (로드맵 6-4, 2026-11-30 사용자 결정): 모든 회차의 진행을 한 화면에서 본다(앱 안의 연구만, 수기 연구 제외)
// - 교사는 담당 회차, 관리자는 모든 회차(보안 규칙으로 받은 회차만 그린다). 예시 학생은 넣지 않는다.
// - 동의·설문·단계 제출에서 남은 수를 누르면 학번·이름 팝업(연구 번호 없음). 채점·태그는 블라인드를 지키려고 수만 보인다.
// - 아직 서버에서 받지 못한 회차는 0으로 보이지 않게 "불러오는 중"으로 둔다.
// - 값이 바뀌면 이 화면이 스스로 다시 그린다(초점과 표의 가로 위치를 지킴). 녹음 수는 화면을 열 때와 회차가 바뀔 때만 받는다.

import { isFirebase } from '../../state/appMode.js';
import { sessionMembers } from '../../state/accountStore.js';
import { getGrading, gradingLoaded } from '../../state/gradingStore.js';
import { interviewsLoaded } from '../../state/interviewStore.js';
import { recordingCounts } from '../../state/recordingStore.js';
import { researchStudents } from '../../state/researchRoster.js';
import { recordsLoaded, sessionRecords } from '../../state/researchStore.js';
import { getSessions, sessionLabel } from '../../state/sessionStore.js';
import { RESEARCH_STAGES } from '../../data/research.js';
import { activityProgress, interviewProgress, raterProgress } from '../../services/researchProgress.js';
import { escapeHtml, formatTime } from '../../ui/dom.js';
import { breadcrumb } from '../../ui/components.js';
import { pendingChecks } from './gradingParts.js';
import { openMissing } from './unsubmittedPopup.js';

const LOADING = '<span class="meta">불러오는 중…</span>';

const STEP_TITLES = {
  consent: '연구 동의에 답하지 않은 학생',
  pre: '사전 설문을 제출하지 않은 학생',
  post: '사후 설문을 제출하지 않은 학생',
  ...Object.fromEntries(RESEARCH_STAGES.map((s) => [`stage${s.n}`, `${s.n}단계 미제출 학생`])),
};

/** 보여 줄 회차(만드는 중인 것은 빼고). 학급 이름이 같은 학년도가 여럿이면 학년도를 붙인다 */
function progressSessions() {
  const { classes, sessions } = getSessions();
  const years = new Set(classes.filter((c) => c.kind === 'homeroom').map((c) => c.year));
  return sessions.filter((s) => !s.sample && !String(s.id).startsWith('pending-')).map((session) => {
    const klass = classes.find((c) => c.id === session.classId);
    const year = klass?.kind === 'homeroom' && years.size > 1 ? `${klass.year} ` : '';
    return { session, label: `${year}${sessionLabel(session)}` };
  });
}

/** 회차에 들어온 학생·일반인과 기록 */
export function sessionPeople(session) {
  if (!isFirebase) return researchStudents({ includeSamples: false, sessionIds: [session.id] }).map((s) => ({ uid: s.id, record: s.record }));
  const records = sessionRecords(session.id);
  return sessionMembers(session.id).filter((u) => u.role === 'student' || u.role === 'guest')
    .map((u) => ({ uid: u.uid, record: records.get(u.uid) ?? null }));
}

const stepOf = (session, kind) => {
  const a = activityProgress(session, sessionPeople(session));
  return kind.startsWith('stage') ? a.stages[kind.slice(5)] : a[kind];
};

/** 활동 하나의 칸: 마친 수 / 전체, 남은 수(names면 누를 수 있음) */
function stepCell(st, { session, label, kind, names, extra = '' }) {
  if (st.off) return '<td><span class="meta">사용 안 함</span></td>';
  if (!st.open && !st.done && !st.started) return '<td><span class="meta">열지 않음</span></td>';
  if (!st.total) return '<td><span class="meta">해당 학생 없음</span></td>';
  const left = st.missing.length;
  let rest = '';
  if (left && names) {
    rest = `<button type="button" class="link-button num" id="rp-${kind}-${escapeHtml(session.id)}" data-missing="${kind}" data-session="${escapeHtml(session.id)}" aria-haspopup="dialog" aria-label="${escapeHtml(`${label} ${STEP_TITLES[kind]} ${left}명 보기`)}">남은 ${left}명</button>`;
  } else if (left) rest = `<span class="meta num">남은 ${left}명</span>`;
  return `<td><span class="progress-cell"><span class="num">${st.done} / ${st.total}명</span>${rest}${extra ? `<span class="meta">${extra}</span>` : ''}${st.open ? '' : '<span class="meta">지금은 닫힘</span>'}</span></td>`;
}

const table = (labelId, heads, rows) => `<div class="table-wrap" role="region" aria-labelledby="${labelId}" tabindex="0"><table class="data-table progress-table">
    <thead><tr>${heads.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;

function pageHtml(list, recordings) {
  const names = isFirebase; // 학번·이름은 서버에서만 받을 수 있다
  const raters = getGrading().raters;
  const data = list.map(({ session, label }) => {
    const ready = recordsLoaded(session.id);
    return {
      session,
      label,
      activity: ready ? activityProgress(session, sessionPeople(session)) : null,
      students: ready ? researchStudents({ includeSamples: false, sessionIds: [session.id] }) : null,
    };
  });
  const head = (d, span = 1) => `<th scope="row"${span > 1 ? ` rowspan="${span}"` : ''}>${escapeHtml(d.label)}${d.session.open ? '' : ' <span class="meta">(탐구 닫힘)</span>'}</th>`;
  const wait = (d, cols) => `<tr>${head(d)}<td colspan="${cols}">${LOADING}</td></tr>`;
  const cell = (d, kind, st, opts = {}) => stepCell(st, { session: d.session, label: d.label, kind, names, ...opts });

  const before = data.map((d) => {
    if (!d.activity) return wait(d, 5);
    const a = d.activity;
    return `<tr>${head(d)}<td class="num">${a.people}명</td>
      ${cell(d, 'consent', a.consent, { extra: `동의 ${a.consent.agreed}명, 참여하지 않음 ${a.consent.declined}명` })}
      ${cell(d, 'pre', a.pre)}${cell(d, 'principle', a.principle, { names: false })}${cell(d, 'post', a.post)}</tr>`;
  });
  const stages = data.map((d) => (d.activity
    ? `<tr>${head(d)}${RESEARCH_STAGES.map((s) => cell(d, `stage${s.n}`, d.activity.stages[s.n])).join('')}</tr>`
    : wait(d, RESEARCH_STAGES.length)));
  const work = data.map((d) => {
    if (!d.students || !gradingLoaded(d.session.id)) return wait(d, 3);
    const rows = raterProgress(d.students, raters, pendingChecks);
    const count = (x, unit, none, pending = 0) => (x.total
      ? `<span class="progress-cell"><span class="num">${x.done} / ${x.total}${unit}</span><span class="meta num">남은 ${x.total - x.done}${unit}${pending ? `, 추가 확인 남음 ${pending}${unit}` : ''}</span></span>`
      : `<span class="meta">${none}</span>`);
    return rows.map((r, i) => `<tr>${i === 0 ? head(d, rows.length) : ''}<td>${escapeHtml(r.rater.name)}</td>
      <td>${count(r.grading, '개', '채점할 증명 없음', r.grading.pending)}</td>
      <td>${count(r.tags, '개', 'AI 대화 없음')}</td></tr>`).join('');
  });
  const recordingCell = (id) => {
    if (!recordings.at) return LOADING;
    const c = recordings.counts.get(id);
    if (!c || c.saved == null) return '<span class="meta">불러오지 못함</span>';
    return `<span class="progress-cell"><span class="num">${c.saved}개</span>${c.waiting ? `<span class="meta num">이 기기에서 올리기 전 ${c.waiting}개</span>` : ''}</span>`;
  };
  const interviews = data.map((d) => {
    const ready = d.students && interviewsLoaded(d.session.id);
    const iv = ready ? interviewProgress(d.students) : null;
    return `<tr>${head(d)}
      <td class="num">${iv ? `${iv.selected}명` : LOADING}</td>
      <td>${iv ? `<span class="progress-cell"><span class="num">${iv.done}명</span>${iv.doneOthers ? `<span class="meta num">대상에서 뺀 학생 ${iv.doneOthers}명 더 있음</span>` : ''}</span>` : LOADING}</td>
      <td>${recordingCell(d.session.id)}</td></tr>`;
  });

  return `<section class="panel" aria-labelledby="rp-before">
      <h2 id="rp-before" class="section-title">동의·설문·원리 활동</h2>
      <p class="meta">마친 학생 수 / 해당하는 학생 수입니다. 설문은 연구에 참여하는 학생만 셉니다.</p>
      ${table('rp-before', ['회차', '들어온 학생', '연구 동의 답변', '사전 설문', '원리 활동', '사후 설문'], before)}
    </section>
    <section class="panel" aria-labelledby="rp-stages">
      <h2 id="rp-stages" class="section-title">단계 제출</h2>
      <p class="meta">제출한 학생 수 / 들어온 학생 수입니다.</p>
      ${table('rp-stages', ['회차', ...RESEARCH_STAGES.map((s) => `${s.n}단계 ${s.short}`)], stages)}
    </section>
    <section class="panel" aria-labelledby="rp-work">
      <div class="section-head"><h2 id="rp-work" class="section-title">채점·대화 태그</h2>
        <p class="meta"><a href="#/teacher/grading">증명 채점</a> · <a href="#/teacher/chats">AI 대화 태그</a></p></div>
      <p class="meta">채점자마다 마친 수 / 전체 수입니다. 채점은 제출한 1·2·4단계 증명을 셉니다. 회차에서 뺀 학생도 기록이 남아 있으면 셉니다. 블라인드 채점을 위해 점수와 학생은 보여 주지 않습니다.</p>
      ${table('rp-work', ['회차', '채점자', '증명 채점', '대화 태그'], work)}
    </section>
    <section class="panel" aria-labelledby="rp-interviews">
      <div class="section-head"><h2 id="rp-interviews" class="section-title">면담·녹음</h2>
        <p class="meta"><a href="#/teacher/interviews">면담</a> · <a href="#/teacher/recordings">녹음 관리</a></p></div>
      <p class="meta">면담은 대상으로 정한 학생과 그중 마친 학생 수입니다.${recordings.at ? ` 녹음 수는 ${escapeHtml(formatTime(recordings.at))} 기준입니다.` : ''}</p>
      ${table('rp-interviews', ['회차', '면담 대상', '마친 면담', '녹음'], interviews)}
    </section>`;
}

export function renderResearchProgress(root) {
  root.innerHTML = `<div class="page page--teacher">
    ${breadcrumb([{ label: '교사 업무판', href: '#/teacher' }, { label: '연구 진행 현황' }])}
    <header class="page-intro">
      <h1>연구 진행 현황</h1>
      <p class="lead">AI와 탐구하기의 모든 회차가 어디까지 진행됐는지 한눈에 봅니다.${isFirebase ? ' 남은 학생 수에 밑줄이 있으면 눌러서 학번과 이름을 볼 수 있어요.' : ''}</p>
    </header>
    <div class="progress-body" data-research-overview></div>
  </div>`;
  const host = root.querySelector('[data-research-overview]');
  let alive = true;
  let shown = '';
  let timer = null;
  let popupOpen = false;
  let recordings = { key: null, at: null, counts: new Map() };

  const loadRecordings = (ids) => {
    const key = ids.join('|');
    if (recordings.key === key) return;
    recordings = { key, at: null, counts: new Map() };
    recordingCounts(ids).catch(() => new Map()).then((counts) => {
      if (!alive || recordings.key !== key) return; // 그사이 화면을 떠났거나 회차가 바뀜
      recordings = { key, at: new Date().toISOString(), counts };
      draw();
    });
  };

  const draw = () => {
    if (!alive || popupOpen) return;
    const list = progressSessions();
    if (list.length) loadRecordings(list.map((x) => x.session.id));
    const html = list.length ? pageHtml(list, recordings)
      : `<section class="panel"><p class="empty-text">아직 담당 회차가 없어요. <a href="#/teacher/settings/sessions">학급·세션 관리</a>에서 회차를 만들면 여기에 나와요.</p></section>`;
    if (html === shown) return;
    shown = html;
    const focusId = host.contains(document.activeElement) ? document.activeElement.id : '';
    const focusRegion = document.activeElement?.matches?.('.table-wrap') ? document.activeElement.getAttribute('aria-labelledby') : '';
    const scrolls = new Map([...host.querySelectorAll('.table-wrap')].map((w) => [w.getAttribute('aria-labelledby'), w.scrollLeft]));
    host.innerHTML = html;
    host.querySelectorAll('.table-wrap').forEach((w) => {
      const id = w.getAttribute('aria-labelledby');
      w.scrollLeft = scrolls.get(id) ?? 0;
      if (focusRegion && id === focusRegion) w.focus({ preventScroll: true });
    });
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  };

  const onData = () => {
    clearTimeout(timer);
    timer = setTimeout(draw, 150);
  };

  const onClick = (event) => {
    const b = event.target.closest('[data-missing]');
    if (!b) return;
    const item = progressSessions().find((x) => x.session.id === b.dataset.session);
    if (!item) return;
    const { session, label } = item;
    const kind = b.dataset.missing;
    const id = b.id;
    popupOpen = true;
    openMissing(session, {
      title: STEP_TITLES[kind],
      note: label,
      missing: () => stepOf(session, kind).missing,
      onClose: () => {
        popupOpen = false;
        // 팝업이 열린 동안 바뀐 값을 그린 뒤, 새로 그려진 단추로 초점을 돌려준다
        setTimeout(() => {
          draw();
          if (alive && !document.querySelector('dialog[open]')) document.getElementById(id)?.focus({ preventScroll: true });
        }, 0);
      },
    });
  };

  draw();
  root.addEventListener('click', onClick);
  window.addEventListener('checkyourprove:data', onData);
  window.addEventListener('checkyourprove:accounts', onData);
  return () => {
    alive = false;
    clearTimeout(timer);
    root.removeEventListener('click', onClick);
    window.removeEventListener('checkyourprove:data', onData);
    window.removeEventListener('checkyourprove:accounts', onData);
  };
}
