// 관리자 > 수기 연구 > 면담 (#/admin/paper/interviews, /interviews/P01)
// 후보는 추천만 하고 선정은 선생님이 한다. 기준값은 앱 수업의 면담과 같다(관리자 설정 > 연구 도구).
// 자료가 없거나 채점 전이라 판단하지 못한 학생은 "해당 없음"과 나누어 보여 준다.

import { INTERVIEW_TYPES } from '../../data/interview.js';
import { MATCH_STATES, paperInterviewCsv, paperMatches, paperQuestions, PENDING_REASONS } from '../../services/paperInterview.js';
import { studentSummaries, studentSummary, surveyResult } from '../../services/paperStudents.js';
import { consentComplete, interviewThresholds } from '../../state/interviewStore.js';
import { ensurePaperRecord, paperInterviewStore, paperRecord, paperSelection, unselectPaper } from '../../state/paperInterviews.js';
import {
  deletePaperRecording, listPaperRecordings, openPaperRecording, paperRecordingsInMemory, paperUploading, retryPaperUploads, savePaperRecording,
} from '../../state/paperRecordings.js';
import { flushPaper, hasUnsavedPaper, onPaperChange, paperCodes, paperSaveState } from '../../state/paperStore.js';
import { recordingFileName } from '../../state/recordingStore.js';
import { bindChartTips, statTiles } from '../../ui/charts.js';
import { breadcrumb, renderNotFound } from '../../ui/components.js';
import { escapeHtml } from '../../ui/dom.js';
import { createInterviewForm } from './interviewForm.js';
import { consentSummary, statusChip, typeChip } from './interviewParts.js';
import { createRecorder } from './interviewRecorder.js';
import { downloadCsv, paperChrome, SAVE_TEXT, withPaper } from './paperParts.js';
import { fillPaperRetention } from './paperRecordingsView.js';
import { transcriptLink, transcriptTag } from './paperTranscriptView.js';
import { handleViewChange, interviewHref, propPanel, studentHref, studentView, surveyPanel, viewPicker } from './paperStudentParts.js';

const AUTO_TYPES = INTERVIEW_TYPES.filter((t) => t.id !== 't6');
const stateTag = (state) => (MATCH_STATES[state] ? ` <span class="tag tag--warn">${escapeHtml(MATCH_STATES[state])}</span>` : '');
const props = (list) => {
  const nums = [...new Set(list.map((x) => x.prop).filter(Boolean))].sort();
  return nums.length ? `명제 ${nums.join('·')}` : '';
};

const matchList = (matches) => (matches.length
  ? `<ul class="iv-matches">${matches.map((m) => `<li>${typeChip(m.type)}${stateTag(m.state)}<span>${escapeHtml(m.text)}</span></li>`).join('')}</ul>`
  : '<p class="empty-text">지금 기준에 맞는 기록이 없습니다.</p>');

/** 판단하지 못한 것을 까닭과 명제마다 묶은 글: "명제 3 활동지 없음: 유형 1·2·3·5" */
function pendingList(pending) {
  const groups = new Map();
  pending.forEach((p) => p.why.forEach((w) => {
    const key = `${p.prop ? `명제 ${p.prop} ` : ''}${PENDING_REASONS[w]}`;
    groups.set(key, [...(groups.get(key) ?? []), p.type.slice(1)]);
  }));
  return [...groups].map(([key, types]) => `${key}: 유형 ${[...new Set(types)].sort().join('·')}`);
}

/** 표 한 칸: 추천, 확인 필요, 판단하지 못한 까닭, 해당 없음 */
function matrixCell(type, r) {
  const own = r.matches.filter((m) => m.type === type);
  const lines = Object.keys(MATCH_STATES).flatMap((state) => {
    const list = own.filter((m) => m.state === state);
    if (!list.length) return [];
    const label = { yes: '추천', estimate: '추천(추정)', unchecked: '추천(대화 확인 전)', check: '확인 필요' }[state];
    return [`<span class="tag${state === 'check' ? ' tag--warn' : ' tag--mint'}">${label}</span> ${props(list)}`];
  });
  const waiting = r.pending.filter((p) => p.type === type);
  if (waiting.length) {
    const why = [...new Set(waiting.flatMap((p) => p.why))].map((w) => PENDING_REASONS[w]).join(', ');
    lines.push(`<span class="meta">판단하지 못함: ${why}${props(waiting) ? ` (${props(waiting)})` : ''}</span>`);
  }
  return lines.length ? `<span class="paper-lines">${lines.map((l) => `<span>${l}</span>`).join('')}</span>` : '<span class="meta">해당 없음</span>';
}

let filter = 'all';

export function renderPaperInterviews(root) {
  return withPaper(root, '면담', () => {
    const draw = () => {
      const { source, klass } = studentView();
      const th = interviewThresholds();
      const everyone = studentSummaries(source).map((s) => ({ code: s.code, klass: s.klass, ...paperMatches(s.code, source, th) }));
      const rows = everyone.filter((r) => klass === 'all' || String(r.klass) === klass);
      const chosen = everyone.filter((r) => paperSelection(r.code));
      const has = (r, type) => r.matches.some((m) => m.type === type && m.state !== 'check');
      const shown = rows.filter((r) => r.matches.some((m) => filter === 'all' || m.type === filter));
      const waits = (r, type) => !r.matches.some((m) => m.type === type) && r.pending.some((p) => p.type === type);
      root.innerHTML = `<div class="page page--teacher page--interview page--paper">
        ${paperChrome('interviews', '활동지, 채점, AI 대화를 보고 면담 후보를 추천합니다. 추천은 참고용이며 면담할 학생은 선생님이 정합니다.')}
        <div data-retention-alert></div>
        <section class="panel" aria-labelledby="pi-chosen">
          <div class="section-head"><h2 id="pi-chosen" class="section-title">면담 대상 (${chosen.length}명)</h2>
            <button type="button" class="button button--secondary button--small" data-action="csv"${everyone.some((r) => paperSelection(r.code) || paperRecord(r.code)) ? '' : ' disabled'}>면담 기록 CSV</button></div>
          ${chosen.length ? `<div class="table-wrap" role="region" aria-labelledby="pi-chosen" tabindex="0"><table class="data-table grade-table">
            <thead><tr><th scope="col">연구 번호</th><th scope="col">반</th><th scope="col">고른 유형</th><th scope="col">상태</th><th scope="col">면담 일시</th><th scope="col">면담 동의</th><th scope="col">질문 메모</th><th scope="col">정하기</th></tr></thead>
            <tbody>${chosen.map((r) => {
              const rec = paperRecord(r.code);
              const qs = rec?.questions ?? [];
              return `<tr><th scope="row" class="num"><a href="${interviewHref(r.code)}">${r.code}</a></th><td>${r.klass}반</td>
                <td><span class="tag-chips">${paperSelection(r.code).types.map((t) => typeChip(t)).join('')}</span></td><td>${statusChip(rec)}</td>
                <td>${rec?.scheduledAt ? escapeHtml(rec.scheduledAt.replace('T', ' ')) : '–'}</td><td>${escapeHtml(consentSummary(rec))}</td>
                <td class="num">${rec ? `${qs.filter((q) => String(q.answer ?? '').trim()).length} / ${qs.length}` : '–'}</td>
                <td><button type="button" class="button button--ghost button--small" data-unselect="${r.code}" aria-label="${r.code} 면담 대상에서 빼기">빼기</button></td></tr>`;
            }).join('')}</tbody></table></div>
            <p class="meta">면담 대상에서 빼도 써 둔 기록과 녹음은 지워지지 않습니다. 다시 정하면 이어서 쓸 수 있습니다.</p>` : '<p class="empty-text">아직 면담 대상으로 정한 학생이 없습니다. 아래 추천 후보에서 학생을 골라 주세요.</p>'}
          <p class="meta">학생 이름은 선생님 컴퓨터에 있는 대응표에서 연구 번호로 찾아 주세요. 이름과 학번은 이 화면에 적지 않습니다.</p>
        </section>
        <section class="panel" aria-labelledby="pi-types">
          <h2 id="pi-types" class="section-title">유형별 후보</h2>
          ${viewPicker({ withClass: true })}
          ${statTiles([...AUTO_TYPES.map((t) => {
            const only = rows.filter((r) => !has(r, t.id) && r.matches.some((m) => m.type === t.id)).length;
            return { label: `유형 ${t.n} ${t.short}`, value: `후보 ${rows.filter((r) => has(r, t.id)).length}명`, sub: `${only ? `확인 필요 ${only}명, ` : ''}판단하지 못함 ${rows.filter((r) => waits(r, t.id)).length}명` };
          }), { label: '유형 6 기타', value: '직접 지정', sub: `면담 대상 ${chosen.filter((r) => paperSelection(r.code).types.includes('t6')).length}명` }])}
          <p class="meta">"판단하지 못함"은 채점 전이거나 자료가 없어서 아직 알 수 없다는 뜻입니다. 후보가 아니라는 뜻이 아니며, 채점과 확인을 마치면 바뀔 수 있습니다.</p>
          <details class="ref-card"><summary>유형별 판정 기준</summary><ul class="answer-list">
            <li><strong>유형 1</strong> 1차시 ${th.lowMax}점 이하이고 3차시 ${th.highMin}점 이상</li>
            <li><strong>유형 2</strong> 1차시 ${th.highMin}점 이상이고 최종 증명의 AI 반영이 ${th.aiShareMin}% 이상(학생이 표시한 값). 색칠이 애매해 아직 확인하지 않았으면 "추정"으로 표시합니다.</li>
            <li><strong>유형 3</strong> 1차시 ${th.highMin}점 이상이고, 3차시에 체크한 증명법이 달라졌거나 점수가 ${th.dropMin}점 이상 떨어짐</li>
            <li><strong>유형 4</strong> 선생님이 AI 대화에 붙인 태그. "단계를 나눈 질문"은 잘 쓴 예, "짧게 해 달라는 요청"과 "목적과 무관한 사용"은 못 쓴 예입니다. AI가 제안한 태그는 쓰지 않습니다.</li>
            <li><strong>유형 5</strong> 2차시에 체크한 AI의 증명법이 1차시와 다른데 3차시도 1차시의 증명법을 유지함. 1차시가 ${th.stickWeakMax}점 이하면 따로 표시합니다.</li>
            <li><strong>유형 3·5</strong> 증명법을 여러 개 체크했으면 자동으로 정하지 않고 "확인 필요"로 표시합니다. 점수가 떨어져 유형 3에 맞으면 추천합니다.</li>
            <li><strong>유형 6</strong> 자동으로 추천하지 않습니다. 선생님이 직접 정합니다.</li>
          </ul><p class="meta">점수와 비율 기준은 앱 수업의 면담과 함께 쓰며 <a href="#/admin/tools">관리자 설정 &gt; 연구 도구</a>에서 바꿉니다.</p></details>
        </section>
        <section class="panel" aria-labelledby="pi-cand">
          <h2 id="pi-cand" class="section-title">추천 후보</h2>
          <div class="paper-filter"><div class="field"><label class="field__label" for="pi-filter">유형</label><select class="field__select" id="pi-filter" name="typeFilter"><option value="all">전체</option>${AUTO_TYPES.map((t) => `<option value="${t.id}"${t.id === filter ? ' selected' : ''}>유형 ${t.n} ${escapeHtml(t.short)}</option>`).join('')}</select></div></div>
          ${shown.length ? `<ul class="iv-cards">${shown.map((r) => `<li class="iv-card${paperSelection(r.code) ? ' is-selected' : ''}" data-candidate="${r.code}">
            <div class="section-head"><h3 class="iv-card__name"><a href="${studentHref(r.code)}">${r.code}</a></h3><span class="tag-chips"><span class="tag">${r.klass}반</span>${paperSelection(r.code) ? '<span class="tag tag--strong">면담 대상</span>' : ''}</span></div>
            ${matchList(filter === 'all' ? r.matches : r.matches.filter((m) => m.type === filter))}
            <div class="actions actions--start"><a class="button button--secondary button--small" href="${interviewHref(r.code)}">${paperSelection(r.code) ? '면담 화면 열기' : '기록을 보고 정하기'}</a></div></li>`).join('')}</ul>` : '<p class="empty-text">지금 기준에 맞는 학생이 없습니다. 채점이 늘어나면 달라질 수 있습니다.</p>'}
        </section>
        <section class="panel" aria-labelledby="pi-all">
          <h2 id="pi-all" class="section-title">모든 학생의 판정</h2>
          <p class="meta">추천되지 않은 학생도 연구 번호를 누르면 면담 대상으로 정할 수 있습니다(유형 6 등). 학생이 쓴 글은 <a href="#/admin/paper/analysis">연구 분석</a>의 "서술한 답 모아 보기"에서도 볼 수 있습니다.</p>
          <div class="table-wrap" role="region" aria-labelledby="pi-all" tabindex="0"><table class="data-table data-table--compact paper-matrix" data-matrix>
            <thead><tr><th scope="col">연구 번호</th>${AUTO_TYPES.map((t) => `<th scope="col">유형 ${t.n}<span class="meta">${escapeHtml(t.short)}</span></th>`).join('')}</tr></thead>
            <tbody>${rows.map((r) => `<tr><th scope="row" class="num"><a href="${interviewHref(r.code)}">${r.code}</a></th>${AUTO_TYPES.map((t) => `<td>${matrixCell(t.id, r)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table></div>
        </section>
      </div>`;
      fillPaperRetention(root);
    };
    const redraw = () => {
      const y = window.scrollY;
      const open = root.querySelector('details')?.open;
      draw();
      root.querySelector('details').open = Boolean(open);
      window.scrollTo(0, y);
    };
    const onChange = (event) => {
      const name = handleViewChange(event) ?? (event.target.name === 'typeFilter' ? 'typeFilter' : null);
      if (!name) return;
      if (name === 'typeFilter') filter = event.target.value;
      redraw();
      root.querySelector(`[name="${name}"]`)?.focus({ preventScroll: true });
    };
    const onClick = (event) => {
      const code = event.target.closest('[data-unselect]')?.dataset.unselect;
      if (code) {
        unselectPaper(code);
        flushPaper();
      }
      if (event.target.closest('[data-action="csv"]')) {
        downloadCsv(paperInterviewCsv(studentSummaries(studentView().source).map((s) => ({ code: s.code, klass: s.klass, selection: paperSelection(s.code), record: paperRecord(s.code) }))
          .filter((r) => r.selection || r.record)), '수기연구-면담기록.csv');
      }
    };
    draw();
    const off = onPaperChange(() => {
      if (!root.contains(document.activeElement) || !document.activeElement.matches('select')) redraw();
    });
    root.addEventListener('change', onChange);
    root.addEventListener('click', onClick);
    return () => {
      off();
      root.removeEventListener('change', onChange);
      root.removeEventListener('click', onClick);
    };
  });
}

// ── 학생 한 명의 면담 ──
export const paperRecordingName = (rec) => recordingFileName({ ...rec, pseudonym: rec.code });

export function renderPaperInterview(root, [code]) {
  return withPaper(root, '면담', () => {
    if (!paperCodes().includes(code)) {
      renderNotFound(root);
      return null;
    }
    const store = paperInterviewStore(code);
    const judge = () => paperMatches(code, studentView().source, interviewThresholds());
    const autoQuestions = (types) => paperQuestions(code, judge().matches, types);
    const recorder = createRecorder({
      allowed: () => Boolean(store.selection() && consentComplete(store.record()) && store.record()?.consent?.recording),
      bitsPerSecond: 64000, // 말소리는 이 정도면 충분하고, 1시간에 약 29MB라 나눠 올리기 쉽다
      store: {
        list: () => listPaperRecordings(code),
        inMemory: paperRecordingsInMemory,
        save: (rec) => savePaperRecording({ ...rec, code }),
        remove: deletePaperRecording,
        open: openPaperRecording,
        retry: retryPaperUploads,
        fileName: paperRecordingName,
        tag: transcriptTag,
        link: transcriptLink,
      },
      footHtml: '녹음은 관리자만 들을 수 있고 내려받기 링크를 만들지 않습니다. 목소리와 말한 이름이 그대로 남으므로 내려받은 파일도 안전하게 보관해 주세요. 모든 녹음과, 녹음을 지우고 남긴 글은 <a href="#/admin/paper/recordings">녹음 관리</a>에서 볼 수 있습니다.',
    });

    const redraw = (focus = null) => {
      const open = [...root.querySelectorAll('[data-paper-prop]')].map((d) => d.open);
      const y = window.scrollY;
      draw();
      root.querySelectorAll('[data-paper-prop]').forEach((d, i) => { d.open = open[i] ?? d.open; });
      if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
      window.scrollTo(0, y);
    };
    const form = createInterviewForm({
      root,
      store,
      redraw,
      autoQuestions,
      matchedTypes: () => new Set(judge().matches.filter((m) => m.state !== 'check').map((m) => m.type)),
      reasonsFor: (types) => judge().matches.filter((m) => types.includes(m.type))
        .map((m) => ({ type: m.type, prop: m.prop, text: MATCH_STATES[m.state] ? `${m.text} (${MATCH_STATES[m.state]})` : m.text })),
      propNumber: (q) => q.prop ?? null,
      memoHelp: '메모와 면담자 칸에는 학생의 이름이나 학번을 적지 마세요.',
      savedText: () => SAVE_TEXT[paperSaveState()],
    });

    function draw() {
      const { source } = studentView();
      const s = studentSummary(code, source);
      const r = judge();
      const sel = store.selection();
      if (sel) ensurePaperRecord(code, autoQuestions(sel.types));
      const waiting = pendingList(r.pending);
      const wide = window.matchMedia?.('(min-width: 56rem)').matches ?? true;
      root.innerHTML = `<div class="page page--teacher page--interview page--paper">
        ${breadcrumb([{ label: '수기 연구', href: '#/admin/paper' }, { label: '면담', href: '#/admin/paper/interviews' }, { label: code }])}
        <header class="page-intro"><h1>${code} 면담</h1>
          <p class="grade-who"><span class="tag tag--strong">${s.klass}반</span>${sel ? statusChip(store.record()) : '<span class="tag">면담 대상 아님</span>'}</p>
          <nav class="an-nav" aria-label="학생 자료"><a class="button button--ghost button--small" href="${studentHref(code)}">학생별 결과</a></nav></header>
        <div class="split grade-layout iv-layout">
          <div class="split__main grade-read iv-read">
            <section class="panel" aria-labelledby="pi-why"><h2 id="pi-why" class="section-title">추천 근거</h2>
              ${viewPicker()}
              ${matchList(r.matches)}
              ${waiting.length ? `<div><h3 class="an-sub">아직 판단하지 못한 것</h3><ul class="answer-list" data-pending>${waiting.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul></div>` : ''}
              ${sel?.reasons?.length ? `<details class="ref-card"><summary>면담 대상으로 정할 때의 근거</summary><ul class="answer-list">${sel.reasons.map((x) => `<li>${typeChip(x.type)}<span>${escapeHtml(x.text)}</span></li>`).join('')}</ul></details>` : ''}
            </section>
            ${s.props.map((p) => propPanel(code, p, source, { open: wide })).join('')}
            ${surveyPanel(surveyResult(code))}
          </div>
          <div class="split__side iv-side">${form.html()}</div>
        </div>
      </div>`;
      recorder.attach(root.querySelector('[data-recorder]'));
    }

    draw();
    const unbind = form.bind();
    const stopTips = bindChartTips(root);
    const onChange = (event) => {
      const name = handleViewChange(event);
      if (name) redraw(`[name="${name}"]`);
    };
    // 쓰는 중에 화면을 다시 그리지 않도록 저장 표시만 바꾼다
    const off = onPaperChange(() => {
      if (paperSaveState() !== 'idle') form.setStatus(SAVE_TEXT[paperSaveState()]);
    });
    const onLeave = (event) => {
      if (hasUnsavedPaper() || paperUploading() || recorder.state !== 'idle') event.preventDefault();
    };
    root.addEventListener('change', onChange);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      off();
      unbind();
      stopTips();
      recorder.dispose();
      flushPaper();
      root.removeEventListener('change', onChange);
      window.removeEventListener('beforeunload', onLeave);
    };
  });
}
