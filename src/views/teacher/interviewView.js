// 교사 화면: 학생 한 명의 면담 (구현 6)
// 왼쪽(읽을 것): 추천 근거, 명제마다 1~4단계 기록 요약과 증명, 사후 설문 서술형 답
// 오른쪽(쓸 것): 면담 이유(유형), 면담 동의 확인(학생·보호자·녹음, 받은 날짜), 일시·면담자·상태, 질문 목록(자동 질문 예시 + 교사 질문, 질문별 학생 답 메모), 전체 메모
// 모든 입력은 바로 저장한다(state/interviewStore.js). 학생·보호자 동의를 표시해야 "완료"로 바꿀 수 있다.

import { CHECKLIST_NONE, MORE_ACCURATE_OPTIONS, REVISION_CHECKLIST, STUCK_RESOLVED_OPTIONS, methodOptionLabel, optionLabel } from '../../data/research.js';
import { aiShareOf, interviewQuestions, postSurveyTexts } from '../../services/interviewCandidates.js';
import { CONSENT_LABELS, consentStatus } from '../../services/surveyAnalysis.js';
import {
  addQuestions, consentComplete, ensureRecord, moveQuestion, recordOf, removeQuestion, selectionOf, selectStudent,
  updateQuestion, updateRecord, updateSelection,
} from '../../state/interviewStore.js';
import { sessionLabel } from '../../state/sessionStore.js';
import { inkStats } from '../../state/inkModel.js';
import { breadcrumb, proofText, renderNotFound } from '../../ui/components.js';
import { splitBar } from '../../ui/charts.js';
import { escapeHtml } from '../../ui/dom.js';
import { statementHtml } from '../../ui/mathText.js';
import { sourceLabel as labelOfSource } from '../../services/analysis.js';
import { sourceOf } from './analysisHomeView.js';
import { interviewRow, interviewRows, matchList, statusChip, typeChip } from './interviewParts.js';
import { createInterviewForm } from './interviewForm.js';
import { createRecorder } from './interviewRecorder.js';

const fmt = (v) => (v == null ? '–' : Number.isInteger(v) ? String(v) : Number(v).toFixed(1));
const methodName = (id, other = '') => (id === 'other' ? `기타${other ? `(${other})` : ''}` : methodOptionLabel(id) || '–');
const text = (v, empty = '–') => escapeHtml(String(v ?? '').trim() || empty);
const dl = (rows) => `<dl class="read-list an-dl">${rows.map(([dt, dd]) => `<div><dt>${escapeHtml(dt)}</dt><dd>${dd}</dd></div>`).join('')}</dl>`;
export function renderInterview(root, [studentId]) {
  const { all } = interviewRows();
  const student = all.find((s) => s.id === studentId);
  if (!student) {
    renderNotFound(root);
    return null;
  }
  // 녹음기는 다시 그려도 이어지도록 화면 밖에 둔다
  const recorder = createRecorder({
    student,
    sessionLabel: sessionLabel(student.session),
    allowed: () => {
      const r = recordOf(student.id);
      return Boolean(selectionOf(student.id) && consentComplete(r) && r?.consent?.recording);
    },
  });

  const autoQuestions = (row, types) => interviewQuestions(row.a, row.matches, types, { student });

  const draw = ({ focus = null } = {}) => {
    const row = interviewRow(student);
    const sel = selectionOf(student.id);
    if (sel && !recordOf(student.id)) ensureRecord(student.id, autoQuestions(row, sel.types));
    const record = recordOf(student.id);
    const order = all.filter((s) => selectionOf(s.id));
    const i = order.findIndex((s) => s.id === student.id);
    const prev = i > 0 ? order[i - 1] : null;
    const next = i >= 0 ? order[i + 1] : null;
    const sourceLabel = labelOfSource(sourceOf());

    root.innerHTML = `<div class="page page--teacher page--interview">
      ${breadcrumb([{ label: '교사 화면', href: '#/teacher' }, { label: '면담', href: '#/teacher/interviews' }, { label: student.pseudonym }])}
      <header class="page-intro">
        <h1>${escapeHtml(student.pseudonym)} 면담${student.sample ? ' <span class="tag tag--proto">예시</span>' : ''}</h1>
        <p class="grade-who"><span class="tag tag--strong">${escapeHtml(sessionLabel(student.session))}</span><span class="tag${consentStatus(student) === 'agreed' ? ' tag--mint' : ''}">연구 동의: ${escapeHtml(CONSENT_LABELS[consentStatus(student)])}</span>${sel ? statusChip(record) : '<span class="tag">면담 대상 아님</span>'}</p>
        <nav class="an-nav" aria-label="다른 면담 대상">
          <a class="button button--ghost button--small" href="#/teacher/analysis/${student.id}">학생 대시보드</a>
          ${prev ? `<a class="button button--ghost button--small" href="#/teacher/interviews/${prev.id}">이전: ${escapeHtml(prev.pseudonym)}</a>` : ''}
          ${next ? `<a class="button button--ghost button--small" href="#/teacher/interviews/${next.id}">다음: ${escapeHtml(next.pseudonym)}</a>` : ''}
        </nav>
      </header>
      <div class="split grade-layout iv-layout">
        <div class="split__main grade-read iv-read" data-iv-read>
          <section class="panel" aria-labelledby="iv-why">
            <h2 id="iv-why" class="section-title">추천 근거</h2>
            <p class="meta">지금 기준값과 점수 출처(${escapeHtml(sourceLabel)})로 계산했습니다.${row.unscored ? ` 점수가 없는 명제 ${row.unscored}개는 유형 1~3을 판정하지 못했습니다.` : ''}</p>
            ${matchList(row.matches)}
            ${sel?.reasons?.length ? `<details class="ref-card"><summary>면담 대상으로 정할 때의 근거</summary><ul class="answer-list">${sel.reasons.map((r) => `<li>${typeChip(r.type)}<span>${escapeHtml(r.text)}</span></li>`).join('')}</ul></details>` : ''}
          </section>
          ${row.a.props.map((p) => propBlock(p)).join('')}
          ${surveyBlock()}
        </div>
        <div class="split__side iv-side">
          ${form.html()}
        </div>
      </div>
    </div>`;
    recorder.attach(root.querySelector('[data-recorder]'));
    if (focus) root.querySelector(focus)?.focus();
  };

  function propBlock(p) {
    const n = p.propIndex + 1;
    const share = aiShareOf(p.ratioMine);
    const checklist = (ids) => {
      const list = ids ?? [];
      if (list.includes(CHECKLIST_NONE.id)) return escapeHtml(CHECKLIST_NONE.label);
      return list.length ? escapeHtml(list.map((id) => REVISION_CHECKLIST.find((c) => c.id === id)?.label ?? id).join(', ')) : '–';
    };
    const studentMsgs = (p.s2?.chat?.messages ?? []).filter((m) => m.role === 'student');
    const proof = (item, field, label) => {
      if (!item) return '';
      const ink = inkStats(item.ink?.[field]).strokes;
      return `<div class="grade-sub"><h4 class="grade-sub__title">${escapeHtml(label)}</h4>${String(item[field] ?? '').trim() ? proofText(item[field]) : ''}${ink ? `<p class="meta">펜으로 쓴 필기가 있습니다(획 ${ink}개). <a href="#/teacher/analysis/${student.id}">대시보드</a>에서 다시 볼 수 있습니다.</p>` : ''}</div>`;
    };
    // 넓은 화면은 펼치고, 폰·태블릿 세로는 접어서 면담 입력란까지 빨리 가게 한다
    const wide = window.matchMedia?.('(min-width: 56rem)').matches ?? true;
    return `<details class="panel iv-prop" data-iv-prop="${n}"${wide ? ' open' : ''}>
      <summary class="iv-prop__summary"><span class="section-title">명제 ${n}</span><span class="meta">1단계 ${fmt(p.totals[1])}점 → 4단계 ${fmt(p.totals[4])}점, ${escapeHtml(methodName(p.s1?.method, p.s1?.methodOther))}</span></summary>
      <p class="proposition__statement iv-prop__statement">${statementHtml(p.problem?.statement ?? '')}</p>
      <div class="iv-stages">
        <div><h3 class="an-sub">1단계 나의 증명</h3>${dl([
          ['증명법', text(methodName(p.s1?.method, p.s1?.methodOther))],
          ['점수', `${fmt(p.totals[1])}점`],
          ['확신', p.confidence[1] == null ? '–' : `${p.confidence[1]} / 5`],
          ['어려웠던 점·막힌 점', text(p.s1?.stuck)],
        ])}</div>
        <div><h3 class="an-sub">2단계 AI 증명</h3>${dl([
          ['AI가 쓴 증명법', text(methodName(p.s2?.aiMethod, p.s2?.aiMethodOther))],
          ['AI 증명 점수', `${fmt(p.totals[2])}점`],
          ['AI에게 한 질문', studentMsgs.length ? `<ol class="iv-asks">${studentMsgs.map((m) => `<li>${escapeHtml(m.text)}</li>`).join('')}</ol>` : '–'],
          ['대화 태그', p.chat.tags.length ? `<span class="tag-chips">${p.chat.tags.map((t) => `<span class="tag">${escapeHtml(t.label)}${t.n > 1 ? ` ×${t.n}` : ''}</span>`).join('')}</span>` : text(p.chat.tagged ? '붙인 태그 없음' : '태그 전')],
          ['도움이 된 점·특징적인 점', text(p.s2?.notable)],
        ])}</div>
        <div><h3 class="an-sub">3단계 비교 분석</h3>${dl([
          ['더 정확한 증명', text(optionLabel(MORE_ACCURATE_OPTIONS, p.s3?.moreAccurate))],
          ['내 증명에서 보완할 점', checklist(p.s3?.myChecklist)],
          ['막힌 점이 AI 증명으로 해결되었나', text(optionLabel(STUCK_RESOLVED_OPTIONS, p.s3?.stuckResolved))],
          ['활용 계획', text(p.s3?.plan)],
          ['AI에 대한 의견', text(p.s3?.aiOpinion)],
        ])}</div>
        <div><h3 class="an-sub">4단계 최종 증명</h3>${dl([
          ['증명법', text(methodName(p.s4?.method, p.s4?.methodOther))],
          ['점수', `${fmt(p.totals[4])}점`],
          ['반영 비율', p.ratioMine == null ? '–' : `<span class="ratio-cell">${splitBar(p.ratioMine)}<span class="num">나 ${p.ratioMine * 10}% · AI ${share}%</span></span>`],
          ['내 증명에서 쓴 부분', text(p.s4?.usedFromMine)],
          ['AI 증명에서 쓴 부분', text(p.s4?.usedFromAi)],
          ['확신', p.confidence[4] == null ? '–' : `${p.confidence[4]} / 5`],
        ])}</div>
      </div>
      <details class="ref-card"><summary>증명 보기 (1·2·4단계)</summary>
        <div class="grade-proof">${proof(p.s1, 'proof', '1단계 나의 증명')}${proof(p.s2, 'aiProof', '2단계 옮겨 적은 AI 증명')}${proof(p.s4, 'proof', '4단계 최종 증명')}</div>
      </details>
    </details>`;
  }

  function surveyBlock() {
    const texts = postSurveyTexts(student);
    return `<section class="panel" aria-labelledby="iv-survey">
      <h2 id="iv-survey" class="section-title">사후 설문 서술형 답</h2>
      ${texts.length ? dl(texts.map((t) => [t.question, escapeHtml(t.text)])) : '<p class="empty-text">사후 설문의 서술형 답이 없습니다.</p>'}
    </section>`;
  }

  const redraw = (focus = null) => {
    const y = window.scrollY;
    draw({ focus });
    window.scrollTo(0, y);
  };

  const { id } = student;
  const form = createInterviewForm({
    root,
    redraw,
    store: {
      selection: () => selectionOf(id),
      record: () => recordOf(id),
      select: (value) => selectStudent(id, value),
      updateSelection: (patch) => updateSelection(id, patch),
      updateRecord: (patch) => updateRecord(id, patch),
      updateQuestion: (qId, patch) => updateQuestion(id, qId, patch),
      addQuestions: (list) => addQuestions(id, list),
      removeQuestion: (qId) => removeQuestion(id, qId),
      moveQuestion: (qId, delta) => moveQuestion(id, qId, delta),
    },
    matchedTypes: () => new Set(interviewRow(student).matches.map((m) => m.type)),
    autoQuestions: (types) => autoQuestions(interviewRow(student), types),
    reasonsFor: (types) => interviewRow(student).matches.filter((m) => types.includes(m.type)).map((m) => ({ type: m.type, problemId: m.problemId, text: m.text })),
    propNumber: (q) => {
      const prop = q.problemId ? interviewRow(student).a.props.find((x) => x.problemId === q.problemId) : null;
      return prop ? prop.propIndex + 1 : null;
    },
  });

  draw();
  const unbind = form.bind();
  return () => {
    recorder.dispose();
    unbind();
  };
}
