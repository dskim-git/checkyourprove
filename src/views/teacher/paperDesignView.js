// 관리자 > 수기 연구 > 설계 근거 (#/admin/paper/design)
// 종이 활동에서 확인한 점 → 근거 자료 → 앱에 반영한 내용 → 앱 수업에서 확인할 점을 잇는다.
// 자료에서 확인한 것, 수업 중 관찰한 것, 나중에 해석한 것을 구분한다. 미리 쓴 초안은 선생님이 확인하기 전까지 "초안"으로 보인다.

import { DESIGN_FIELDS, DESIGN_KINDS } from '../../data/paperStudy.js';
import { designNote, designNotes, flushPaper, hasUnsavedPaper, onPaperChange, paperSaveState, saveDesignNote } from '../../state/paperStore.js';
import { escapeHtml } from '../../ui/dom.js';
import { paperChrome, SAVE_TEXT, withPaper } from './paperParts.js';

const kindLabel = (id) => DESIGN_KINDS.find((k) => k.id === id)?.label ?? '종류를 고르지 않음';

export function renderPaperDesign(root) {
  return withPaper(root, '설계 근거', () => {
    let editing = null; // 고치고 있는 항목 id
    let removed = null; // 방금 지운 항목 id(되돌리기)
    let kind = 'all';

    const card = (d) => (d.id === editing ? `<li class="panel" data-note="${escapeHtml(d.id)}">
        <h2 class="section-title">설계 근거 고치기</h2>
        <div class="field"><label class="field__label" for="pd-kind">종류</label><select class="field__select" id="pd-kind" name="kind"><option value="">고르지 않음</option>${DESIGN_KINDS.map((k) => `<option value="${k.id}"${k.id === d.kind ? ' selected' : ''}>${escapeHtml(k.label)}</option>`).join('')}</select></div>
        ${DESIGN_FIELDS.map((f) => `<div class="field"><label class="field__label" for="pd-${f.key}">${escapeHtml(f.label)}</label>${f.rows === 1
          ? `<input class="field__input" id="pd-${f.key}" name="${f.key}" value="${escapeHtml(d[f.key] ?? '')}">`
          : `<textarea class="field__input" id="pd-${f.key}" name="${f.key}" rows="${f.rows}">${escapeHtml(d[f.key] ?? '')}</textarea>`}</div>`).join('')}
        <div class="actions actions--start"><button type="button" class="button button--primary" data-action="close">다 고쳤어요</button>
          <button type="button" class="button button--ghost" data-action="remove">지우기</button></div>
      </li>` : `<li class="panel" data-note="${escapeHtml(d.id)}">
        <div class="section-head"><h2 class="section-title">${escapeHtml(d.title || '제목 없음')}</h2>
          <button type="button" class="button button--secondary button--small" data-action="edit" aria-label="${escapeHtml(d.title || '제목 없음')} 고치기">고치기</button></div>
        <p class="grade-who"><span class="tag">${escapeHtml(kindLabel(d.kind))}</span>${d.draft ? '<span class="tag tag--warn">초안, 확인 필요</span>' : ''}</p>
        <dl class="read-list">${DESIGN_FIELDS.slice(1).map((f) => `<div><dt>${escapeHtml(f.label)}</dt><dd>${escapeHtml(d[f.key] || '아직 쓰지 않았습니다.')}</dd></div>`).join('')}</dl>
        ${d.draft ? '<div class="actions actions--start"><button type="button" class="button button--secondary button--small" data-action="approve">내용이 맞아요</button></div>' : ''}
      </li>`);

    const draw = (focus = null) => {
      const notes = designNotes();
      const shown = notes.filter((d) => kind === 'all' || d.kind === kind || d.id === editing);
      root.innerHTML = `<div class="page page--teacher page--paper">
        ${paperChrome('design', '종이 활동에서 확인한 점이 앱의 설계로 어떻게 이어졌는지 정리합니다. 관리자만 볼 수 있습니다.')}
        <section class="panel" aria-label="설계 근거 고르기"><div class="paper-filter">
          <div class="field"><label class="field__label" for="pd-filter">종류</label><select class="field__select" id="pd-filter" name="filter">${[{ id: 'all', label: '전체' }, ...DESIGN_KINDS].map((k) => `<option value="${k.id}"${k.id === kind ? ' selected' : ''}>${escapeHtml(k.label)}</option>`).join('')}</select></div>
          <button type="button" class="button button--secondary" data-action="add">새로 쓰기</button></div>
          <p class="meta">모두 ${notes.length}개이고, 확인이 필요한 초안은 ${notes.filter((d) => d.draft).length}개입니다. 초안의 숫자는 2026년 11월 30일 판독 초안과 대화에서 센 것이어서, 답을 확인하면 달라질 수 있습니다. "앱에 반영한 내용"은 지금 앱에 있는 기능을 연결해 본 것이므로, 정말 종이 활동 때문에 그렇게 만들었는지 확인한 뒤 "내용이 맞아요"를 눌러 주세요. 수업 중 관찰한 것은 선생님이 직접 써 주세요.</p>
          <p class="save-status" data-save role="status"></p>
          ${removed ? '<div class="actions actions--start"><span>설계 근거를 지웠습니다.</span><button type="button" class="button button--ghost button--small" data-action="restore">되돌리기</button></div>' : ''}
        </section>
        ${shown.length ? `<ul class="paper-design">${shown.map(card).join('')}</ul>` : '<p class="empty-text">조건에 맞는 설계 근거가 없습니다.</p>'}
      </div>`;
      drawSave();
      if (focus) root.querySelector(focus)?.focus();
    };
    const drawSave = () => {
      const el = root.querySelector('[data-save]');
      if (el) el.textContent = SAVE_TEXT[paperSaveState()];
    };
    const inNote = (id, sel) => `[data-note="${CSS.escape(id)}"] ${sel}`;

    const onClick = (event) => {
      const b = event.target.closest('[data-action]');
      const id = b?.closest('[data-note]')?.dataset.note;
      if (!b) return;
      const { action } = b.dataset;
      if (action === 'add') {
        editing = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        removed = null;
        saveDesignNote(editing, { title: '', kind: kind === 'all' ? '' : kind, createdAt: new Date().toISOString(), draft: false, removed: false });
        draw('#pd-title');
      } else if (action === 'edit') {
        editing = id;
        removed = null;
        draw('#pd-title');
      } else if (action === 'close') {
        editing = null;
        flushPaper();
        draw(inNote(id, '[data-action="edit"]'));
      } else if (action === 'approve') {
        saveDesignNote(id, { draft: false });
        draw(inNote(id, '[data-action="edit"]'));
      } else if (action === 'remove') {
        saveDesignNote(id, { removed: true });
        editing = null;
        removed = id;
        draw('[data-action="restore"]');
      } else if (action === 'restore' && designNote(removed)) {
        const back = removed;
        saveDesignNote(back, { removed: false });
        removed = null;
        draw(inNote(back, '[data-action="edit"]'));
      }
    };
    const onInput = ({ target: t }) => {
      if (editing && t.closest('[data-note]') && DESIGN_FIELDS.some((f) => f.key === t.name)) saveDesignNote(editing, { [t.name]: t.value });
    };
    const onChange = ({ target: t }) => {
      if (t.name === 'filter') {
        kind = t.value;
        draw('#pd-filter');
      } else if (editing && t.name === 'kind') saveDesignNote(editing, { kind: t.value });
    };
    const onLeave = (event) => {
      if (hasUnsavedPaper()) event.preventDefault();
    };
    draw();
    const off = onPaperChange(drawSave);
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      off();
      flushPaper();
      root.removeEventListener('click', onClick);
      root.removeEventListener('input', onInput);
      root.removeEventListener('change', onChange);
      window.removeEventListener('beforeunload', onLeave);
    };
  });
}
