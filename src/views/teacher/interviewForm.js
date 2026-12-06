// 면담 화면의 쓰는 쪽: 면담 이유, 동의 확인, 녹음 칸, 면담 정보, 질문과 메모. 앱 수업의 면담과 수기 연구의 면담이 함께 쓴다.
// 모든 입력은 바로 저장한다. 학생·보호자 동의를 표시해야 "완료"로 바꿀 수 있다.

import { INTERVIEW_CONSENTS, INTERVIEW_STATUS, INTERVIEW_TYPES, interviewType } from '../../data/interview.js';
import { consentComplete } from '../../state/interviewStore.js';
import { notice } from '../../ui/components.js';
import { escapeHtml, newId } from '../../ui/dom.js';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const clock = () => new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });

/**
 * store: { selection(), record(), select({ types, reasons, note }), updateSelection(patch), updateRecord(patch) → 완료로 바꿨는지,
 *          updateQuestion(id, patch), addQuestions(list), removeQuestion(id), moveQuestion(id, 방향) }
 * matchedTypes(): 지금 추천하는 유형 Set, autoQuestions(types), reasonsFor(types): 정할 때 남길 근거, propNumber(질문): 명제 번호 또는 null,
 * memoHelp: 메모 위에 둘 안내, savedText(): 저장 표시를 따로 할 때 보여 줄 글, redraw(초점을 둘 곳), types: 고를 수 있는 유형(기본은 앱 수업의 6개)
 */
export function createInterviewForm({ root, store, matchedTypes, autoQuestions, reasonsFor, propNumber, redraw, memoHelp = '', savedText = null, types = INTERVIEW_TYPES }) {
  let status = '';

  function selectBlock(sel) {
    const matched = matchedTypes();
    const pills = (checked) => types.map((t) => `<label class="pick pick--tag${matched.has(t.id) ? ' is-ai' : ''}"><input type="checkbox" name="selType" value="${t.id}"${checked(t) ? ' checked' : ''}><span>유형 ${t.n} · ${escapeHtml(t.short)}${matched.has(t.id) ? ' <span class="tag">추천</span>' : ''}</span></label>`).join('');
    const noteField = (value) => `<div class="field"><label class="field__label" for="iv-note">유형 6을 고른 이유</label><input type="text" class="field__input" id="iv-note" name="selNote" value="${escapeHtml(value ?? '')}" placeholder="예: 수업에 대한 의견을 자세히 씀"></div>`;
    if (!sel) {
      return `<section class="panel iv-box" aria-labelledby="iv-select">
        <h2 id="iv-select" class="section-title">면담 대상으로 정하기</h2>
        ${notice('eye', '아직 면담 대상이 아닙니다', '면담 이유로 남길 유형을 고르고 정하면 면담 기록을 쓸 수 있습니다. "추천"은 지금 기준에 맞는 유형입니다.')}
        <fieldset class="choice-group"><legend>면담 이유</legend><div class="pick-group__options">${pills((t) => matched.has(t.id))}</div></fieldset>
        ${noteField('')}
        <p class="field__error" data-select-error hidden></p>
        <div class="actions actions--start"><button type="button" class="button button--primary" data-action="select">면담 대상으로 정하기</button></div>
      </section>`;
    }
    return `<section class="panel iv-box" aria-labelledby="iv-select">
      <h2 id="iv-select" class="section-title">면담 이유</h2>
      <fieldset class="choice-group"><legend class="meta">고른 유형 (하나 이상)</legend><div class="pick-group__options">${pills((t) => sel.types.includes(t.id))}</div></fieldset>
      <p class="field__error" data-select-error hidden></p>
      ${sel.types.includes('t6') ? noteField(sel.note) : ''}
    </section>`;
  }

  function recordForm(r) {
    const canFinish = consentComplete(r);
    return `<section class="panel iv-box" aria-labelledby="iv-consent">
        <h2 id="iv-consent" class="section-title">면담 동의 확인</h2>
        <p class="meta">서면 동의서는 종이로 받고, 받은 날짜를 표시합니다. 학생과 보호자 동의를 표시해야 면담을 "완료"로 저장할 수 있습니다.</p>
        <div class="iv-consents">${INTERVIEW_CONSENTS.map((c) => `<div class="iv-consent">
          <label class="check"><input type="checkbox" name="consent" value="${c.id}"${r.consent?.[c.id] ? ' checked' : ''}><span>${escapeHtml(c.label)}${c.required ? ' <span class="field__req">필수</span>' : ''}${c.help ? ` <span class="meta">${escapeHtml(c.help)}</span>` : ''}</span></label>
          <input type="date" class="field__input iv-consent__date" name="consentDate" data-consent="${c.id}" value="${escapeHtml(r.consent?.[c.id] ?? '')}" aria-label="${escapeHtml(c.label)} 받은 날짜"${r.consent?.[c.id] ? '' : ' disabled'}>
        </div>`).join('')}</div>
      </section>
      <section class="panel iv-box" aria-labelledby="iv-rec">
        <h2 id="iv-rec" class="section-title">면담 녹음</h2>
        <div class="rec" data-recorder></div>
      </section>
      <section class="panel iv-box" aria-labelledby="iv-info">
        <h2 id="iv-info" class="section-title">면담 정보</h2>
        <div class="iv-info">
          <div class="field"><label class="field__label" for="iv-when">면담 일시</label><input type="datetime-local" class="field__input" id="iv-when" name="scheduledAt" value="${escapeHtml(r.scheduledAt ?? '')}"></div>
          <div class="field"><label class="field__label" for="iv-who">면담자</label><input type="text" class="field__input" id="iv-who" name="interviewer" value="${escapeHtml(r.interviewer ?? '')}" placeholder="예: 담당 교사"></div>
        </div>
        <fieldset class="choice-group"><legend>상태</legend><div class="pick-group__options">${INTERVIEW_STATUS.map((s) => {
          const off = s.id === 'done' && !canFinish && r.status !== 'done';
          return `<label class="pick pick--tag${off ? ' is-unavailable' : ''}"><input type="radio" name="status" value="${s.id}"${r.status === s.id ? ' checked' : ''}${off ? ' disabled aria-describedby="iv-done-help"' : ''}><span>${escapeHtml(s.label)}</span></label>`;
        }).join('')}</div></fieldset>
        ${canFinish ? '' : '<p class="field__help" id="iv-done-help">학생 면담 동의와 보호자 동의를 표시하면 "완료"를 고를 수 있습니다.</p>'}
      </section>
      <section class="panel iv-box" aria-labelledby="iv-qs">
        <div class="section-head">
          <h2 id="iv-qs" class="section-title">질문 (${r.questions.length})</h2>
          <button type="button" class="button button--ghost button--small" data-action="regen">자동 질문 다시 넣기</button>
        </div>
        <p class="meta">자동 질문은 고른 유형과 학생 기록으로 만든 예시입니다. 글을 고치거나 빼고, 질문을 더하세요. 메모는 쓰는 대로 저장됩니다.</p>
        ${memoHelp ? `<p class="meta">${escapeHtml(memoHelp)}</p>` : ''}
        ${r.questions.length ? `<ol class="iv-questions">${r.questions.map((q, i) => questionItem(q, i, r.questions.length)).join('')}</ol>` : '<p class="empty-text">질문이 없습니다. 아래에서 더하거나 자동 질문을 다시 넣으세요.</p>'}
        <div class="field iv-add">
          <label class="field__label" for="iv-new-q">질문 더하기</label>
          <textarea class="field__input" id="iv-new-q" name="newQuestion" rows="2" placeholder="예: 최종 증명을 쓸 때 가장 오래 고민한 줄은 어디인가요?"></textarea>
          <p class="field__error" data-new-q-error hidden>질문을 쓰세요.</p>
          <div class="actions actions--start"><button type="button" class="button button--secondary button--small" data-action="add-q">질문 더하기</button></div>
        </div>
      </section>
      <section class="panel iv-box" aria-labelledby="iv-memo-h">
        <h2 id="iv-memo-h" class="section-title">전체 메모</h2>
        <div class="field"><label class="field__label visually-hidden" for="iv-memo">전체 메모</label><textarea class="field__input" id="iv-memo" name="memo" rows="5" placeholder="면담 분위기, 질문 밖에서 나온 이야기, 후속 확인할 것">${escapeHtml(r.memo ?? '')}</textarea></div>
        <p class="save-status" data-iv-status role="status" aria-live="polite">${escapeHtml(status)}</p>
      </section>`;
  }

  function questionItem(q, i, total) {
    const t = q.type ? interviewType(q.type) : null;
    const prop = propNumber(q);
    return `<li class="iv-q" data-q="${escapeHtml(q.id)}">
      <p class="iv-q__meta"><span class="num iv-q__num">${i + 1}</span><span class="tag${q.source === 'teacher' ? ' tag--strong' : ''}">${q.source === 'teacher' ? '교사 질문' : '자동 질문'}</span>${t ? `<span class="tag">유형 ${t.n}</span>` : ''}${prop ? `<span class="tag">명제 ${prop}</span>` : ''}</p>
      <div class="field"><label class="field__label" for="q-text-${i}">질문</label><textarea class="field__input" id="q-text-${i}" name="qText" rows="3">${escapeHtml(q.text)}</textarea></div>
      <div class="field"><label class="field__label" for="q-ans-${i}">학생 답 메모</label><textarea class="field__input" id="q-ans-${i}" name="qAnswer" rows="3" placeholder="학생이 한 말을 짧게 적어 두세요">${escapeHtml(q.answer ?? '')}</textarea></div>
      <div class="actions actions--start iv-q__actions">
        <button type="button" class="button button--ghost button--small" data-action="q-up"${i === 0 ? ' disabled' : ''}>위로</button>
        <button type="button" class="button button--ghost button--small" data-action="q-down"${i === total - 1 ? ' disabled' : ''}>아래로</button>
        <button type="button" class="button button--ghost button--small" data-action="q-remove">빼기</button>
      </div>
    </li>`;
  }

  const setStatus = (text) => {
    status = text;
    const el = root.querySelector('[data-iv-status]');
    if (el && el.textContent !== text) el.textContent = text;
  };
  const saved = (message = null) => setStatus(message ?? savedText?.() ?? `저장함 ${clock()}`);

  const onInput = (event) => {
    const t = event.target;
    const qId = t.closest('[data-q]')?.dataset.q;
    if (t.name === 'qText' && qId) {
      if (t.value.trim()) store.updateQuestion(qId, { text: t.value });
    } else if (t.name === 'qAnswer' && qId) store.updateQuestion(qId, { answer: t.value });
    else if (t.name === 'memo' || t.name === 'interviewer') store.updateRecord({ [t.name]: t.value });
    else if (t.name === 'selNote' && store.selection()) store.updateSelection({ note: t.value.trim() });
    else return;
    saved();
  };

  const onChange = (event) => {
    const t = event.target;
    if (t.name === 'consent') {
      store.updateRecord({ consent: { [t.value]: t.checked ? today() : null } });
      saved();
      redraw(`input[name="consent"][value="${t.value}"]`);
    } else if (t.name === 'consentDate') {
      if (t.value) store.updateRecord({ consent: { [t.dataset.consent]: t.value } });
      saved();
    } else if (t.name === 'scheduledAt') {
      store.updateRecord({ scheduledAt: t.value });
      saved();
    } else if (t.name === 'status') {
      const ok = store.updateRecord({ status: t.value });
      saved(ok ? `상태: ${INTERVIEW_STATUS.find((s) => s.id === t.value).label} (${clock()})` : '학생·보호자 동의를 먼저 표시하세요.');
      redraw(`input[name="status"][value="${store.record().status}"]`);
    } else if (t.name === 'selType' && store.selection()) {
      const types = [...root.querySelectorAll('input[name="selType"]:checked')].map((b) => b.value);
      const err = root.querySelector('[data-select-error]');
      if (!types.length) {
        t.checked = true;
        err.textContent = '유형을 하나 이상 고르세요. 면담 대상에서 빼려면 면담 목록에서 빼세요.';
        err.hidden = false;
        return;
      }
      store.updateSelection({ types });
      saved();
      redraw(`input[name="selType"][value="${t.value}"]`);
    }
  };

  const onClick = (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const qId = btn.closest('[data-q]')?.dataset.q;
    if (action === 'select') {
      const types = [...root.querySelectorAll('input[name="selType"]:checked')].map((b) => b.value);
      const note = root.querySelector('[name="selNote"]')?.value.trim() ?? '';
      const err = root.querySelector('[data-select-error]');
      if (!types.length || (types.includes('t6') && !note)) {
        err.textContent = !types.length ? '유형을 하나 이상 고르세요.' : '유형 6을 고른 이유를 쓰세요.';
        err.hidden = false;
        return;
      }
      store.select({ types, reasons: [...reasonsFor(types), ...(types.includes('t6') ? [{ type: 't6', problemId: null, text: note }] : [])], note });
      saved('면담 대상으로 정했습니다.');
      redraw('input[name="consent"]');
    } else if (action === 'regen') {
      const before = store.record().questions.length;
      store.addQuestions(autoQuestions(store.selection().types));
      const added = store.record().questions.length - before;
      saved(added ? `자동 질문 ${added}개를 더했습니다.` : '빠진 자동 질문이 없습니다.');
      redraw('[data-action="regen"]');
    } else if (action === 'add-q') {
      const box = root.querySelector('[name="newQuestion"]');
      const value = box.value.trim();
      if (!value) {
        root.querySelector('[data-new-q-error]').hidden = false;
        box.setAttribute('aria-invalid', 'true');
        box.focus();
        return;
      }
      store.addQuestions([{ id: newId('tq'), text: value, source: 'teacher', type: null, problemId: null }]);
      saved();
      redraw('[name="newQuestion"]');
    } else if (qId && (action === 'q-up' || action === 'q-down')) {
      store.moveQuestion(qId, action === 'q-up' ? -1 : 1);
      saved();
      redraw(`[data-q="${qId}"] [data-action="${action}"]:not(:disabled), [data-q="${qId}"] textarea`);
    } else if (qId && action === 'q-remove') {
      const q = store.record().questions.find((x) => x.id === qId);
      if (String(q?.answer ?? '').trim() && !window.confirm('이 질문에 쓴 학생 답 메모도 함께 지워집니다. 뺄까요?')) return;
      store.removeQuestion(qId);
      saved();
      redraw('#iv-qs');
    }
  };

  return {
    html: () => {
      const sel = store.selection();
      const record = store.record();
      return `${selectBlock(sel)}${sel && record ? recordForm(record) : ''}`;
    },
    setStatus,
    /** 이벤트를 건다. 돌려준 함수를 부르면 푼다 */
    bind() {
      root.addEventListener('input', onInput);
      root.addEventListener('change', onChange);
      root.addEventListener('click', onClick);
      return () => {
        root.removeEventListener('input', onInput);
        root.removeEventListener('change', onChange);
        root.removeEventListener('click', onClick);
      };
    },
  };
}
