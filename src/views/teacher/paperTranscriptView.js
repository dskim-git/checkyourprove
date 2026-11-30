// 관리자 > 수기 연구 > 면담 글 (#/admin/paper/recordings/rec-…)
// 녹음 하나를 글로 바꾸고, 들으면서 글과 말한 사람을 고친다. 글로 바꾸기는 관리자가 눌러 확인할 때만 시작한다.

import { INTERVIEW_CONSENTS } from '../../data/interview.js';
import { clock, mergeSegment, replaceText, SPEAKER_ROLES, SPEAKERS, speakerLabel, splitSegment, transcriptText } from '../../services/paperTranscript.js';
import { paperRecord } from '../../state/paperInterviews.js';
import { openPaperRecording } from '../../state/paperRecordings.js';
import { onPaperChange, recordingRow } from '../../state/paperStore.js';
import { dropTranscriptDraft, editTranscript, hasUnsavedText, isTranscribing, saveTranscript, transcribeRecording, transcriptDraft } from '../../state/paperTranscripts.js';
import { formatDuration, recordingFileName } from '../../state/recordingStore.js';
import { audioPlayerHtml, bindPlayers, handleAudioSkip } from '../../ui/audioPlayer.js';
import { breadcrumb, notice, renderNotFound } from '../../ui/components.js';
import { escapeHtml, formatDateTime } from '../../ui/dom.js';
import { downloadCsv, SAVE_TEXT, withPaper } from './paperParts.js';
import { interviewHref } from './paperStudentParts.js';

export const transcriptHref = (id) => `#/admin/paper/recordings/${id}`;
/** 녹음 목록에 붙이는 링크. 서버에 올린 녹음만 글로 바꿀 수 있다 */
export const transcriptLink = (rec, label) => (rec.pending || rec.deleting ? '' : `<a class="button button--secondary button--small" href="${transcriptHref(rec.id)}" aria-label="${escapeHtml(label)} ${rec.transcript ? '글 보기' : '글로 바꾸기'}">${rec.transcript ? '글 보기' : '글로 바꾸기'}</a>`);
export const transcriptTag = (rec) => (rec.transcript ? (rec.transcript.doneAt ? '<span class="tag tag--mint">글 확인 마침</span>' : '<span class="tag tag--warn">글 확인 전</span>') : '');

const ASK = `이 녹음을 글로 바꿀까요?

음성 파일이 Microsoft Azure의 한국 리전으로 전송됩니다. 길이에 따라 요금이 나올 수 있습니다.
동의서에 녹음과 함께, 음성을 외부 서비스로 보내 글로 바꾸는 것도 들어 있는지 먼저 확인해 주세요.`;

export function renderPaperTranscript(root, [id]) {
  return withPaper(root, '면담 글', () => {
    if (!recordingRow(id)) {
      renderNotFound(root);
      return null;
    }
    const { code } = recordingRow(id);
    let url = '';
    let opening = false;
    let message = '';
    let alive = true;
    let shown = ''; // 지금 그려진 화면이 무엇인지(바뀌었을 때만 다시 그린다)

    const missing = () => INTERVIEW_CONSENTS.filter((c) => !paperRecord(code)?.consent?.[c.id]).map((c) => c.label);
    const state = () => {
      const row = recordingRow(id);
      return JSON.stringify([Boolean(row?.deleted), Boolean(row?.deleting), transcriptDraft(id)?.rev ?? 0, isTranscribing(id), missing()]);
    };
    const statusText = () => {
      const d = transcriptDraft(id);
      if (!d) return '';
      if (d.status === 'conflict') return '';
      return d.status === 'error' ? `${d.error || '저장하지 못했어요.'} 고친 글은 이 탭에 남아 있습니다.` : SAVE_TEXT[d.status] ?? '';
    };

    function audioPanel(row) {
      if (row.deleted) return '<p class="meta">녹음은 지웠고 글만 남아 있습니다.</p>';
      if (row.deleting) return '<p class="meta">녹음을 지우다가 멈췄습니다. 녹음 관리에서 다시 지워 주세요.</p>';
      return url ? audioPlayerHtml({ url, label: `${code} 면담 듣기`, durationMs: row.durationMs })
        : `<div class="actions actions--start"><button type="button" class="button button--secondary button--small" data-action="open"${opening ? ' disabled' : ''}>${opening ? '녹음을 받는 중…' : '듣기 준비'}</button></div>
          <p class="meta">듣기를 준비하면 글의 시각을 눌러 그 부분부터 들을 수 있습니다.</p>`;
    }

    function startPanel(row) {
      const busy = isTranscribing(id);
      const need = missing();
      const again = Boolean(row.transcript);
      const button = `<div class="actions actions--start"><button type="button" class="button ${again ? 'button--ghost' : 'button--primary'}" data-action="transcribe"${busy || need.length ? ' disabled' : ''}>${busy ? '글로 바꾸는 중…' : again ? '처음부터 다시 글로 바꾸기' : '글로 바꾸기'}</button></div>`;
      const waiting = busy ? '<p class="meta" role="status">몇 분 걸릴 수 있습니다. 이 탭을 닫지 마세요. 다른 화면으로 가도 계속됩니다.</p>' : '';
      const blocked = need.length ? `<p class="meta"><a href="${interviewHref(code)}">면담 화면</a>에서 먼저 표시해 주세요: ${escapeHtml(need.join(', '))}</p>` : '';
      if (again) return `<details class="ref-card"${busy ? ' open' : ''}><summary>다시 글로 바꾸기</summary><p class="meta">지금 글과 고친 내용이 모두 새 글로 바뀝니다. 이때도 음성 파일이 Azure로 전송됩니다.</p>${button}${waiting}${blocked}</details>`;
      return `<p>음성을 Microsoft Azure의 한국 리전으로 보내 글로 바꾸고, 말한 사람을 나눕니다. Azure 문서에는 결과를 돌려준 뒤 음성과 글을 저장하지 않는다고 되어 있습니다. 연구 번호는 보내지 않습니다.</p>
        <p class="meta">동의서에 녹음과 함께, 음성을 외부 서비스로 보내 글로 바꾸는 것도 들어 있는지 먼저 확인해 주세요. 녹음에서 말한 이름도 함께 전송됩니다.</p>${button}${waiting}${blocked}`;
    }

    const roleSelect = (d, n) => `<div class="field"><label class="field__label" for="pt-role-${n}">화자 ${n}</label><select class="field__select" id="pt-role-${n}" data-role="${n}"><option value="">정하지 않음</option>${SPEAKER_ROLES.map((r) => `<option value="${r.id}"${d.roles[n] === r.id ? ' selected' : ''}>${r.label}</option>`).join('')}</select></div>`;

    const segment = (d, s, i) => `<li class="paper-say" data-i="${i}">
      <div class="paper-say__head">
        <button type="button" class="button button--ghost button--small num" data-action="play"${url ? '' : ' disabled'} aria-label="${clock(s.at)}부터 듣기">${clock(s.at)}</button>
        <select class="field__select" data-speaker aria-label="${clock(s.at)}에 말한 사람">${SPEAKERS.map((n) => `<option value="${n}"${n === s.speaker ? ' selected' : ''}>${escapeHtml(speakerLabel(d.roles, n))}</option>`).join('')}</select>
      </div>
      <textarea class="field__input" data-text rows="${Math.min(8, Math.max(1, Math.ceil(s.text.length / 60)))}" aria-label="${clock(s.at)}에 한 말">${escapeHtml(s.text)}</textarea>
      <div class="actions actions--start">
        <button type="button" class="button button--ghost button--small" data-action="split" aria-label="${clock(s.at)}의 말을 커서에서 나누기">나누기</button>
        ${i ? '<button type="button" class="button button--ghost button--small" data-action="merge" aria-label="${clock(s.at)}의 말을 위와 합치기">합치기</button>' : ''}
        <button type="button" class="button button--ghost button--small" data-action="remove" aria-label="${clock(s.at)}의 말 빼기">빼기</button>
      </div></li>`;

    const textPanel = (d, row) => `<section class="panel" aria-labelledby="pt-text">
        <div class="section-head"><h2 id="pt-text" class="section-title">글 (${d.segments.length}개)</h2>
          <div class="actions actions--start"><button type="button" class="button button--secondary button--small" data-action="download">글 내려받기</button></div></div>
        <p class="meta">자동으로 바꾼 글에는 틀린 말이나 바뀐 화자가 있을 수 있습니다. 들으면서 확인해 주세요. 학생이나 다른 사람의 이름은 "○○"처럼 바꿔 주세요. 고치기 전의 글은 따로 남기지 않습니다. "나누기"는 커서가 있는 곳에서 말을 둘로 나누고, "합치기"는 바로 위의 말과 합칩니다.</p>
        <div class="paper-filter">${SPEAKERS.filter((n) => n < 3 || d.segments.some((s) => s.speaker === n)).map((n) => roleSelect(d, n)).join('')}</div>
        <form class="paper-filter" data-replace>
          <div class="field"><label class="field__label" for="pt-find">찾을 말 (이름 등)</label><input class="field__input" id="pt-find" name="find" autocomplete="off"></div>
          <div class="field"><label class="field__label" for="pt-to">바꿀 말</label><input class="field__input" id="pt-to" name="to" value="○○" autocomplete="off"></div>
          <button type="submit" class="button button--secondary button--small">모두 바꾸기</button>
        </form>
        ${d.segments.length ? `<ol class="paper-says">${d.segments.map((s, i) => segment(d, s, i)).join('')}</ol>` : '<p class="empty-text">남은 글이 없습니다.</p>'}
        <label class="check"><input type="checkbox" data-done${d.done ? ' checked' : ''}><span>녹음을 들으며 글과 말한 사람을 확인했습니다</span></label>
        ${row.deleted ? '' : startPanel(row)}
      </section>`;

    function draw() {
      if (!alive) return;
      const row = recordingRow(id);
      const d = transcriptDraft(id);
      shown = state();
      if (!row || (row.deleted && !d)) {
        root.innerHTML = `<div class="page page--teacher page--paper">${breadcrumb([{ label: '수기 연구', href: '#/admin/paper' }, { label: '녹음 관리', href: '#/admin/paper/recordings' }, { label: '면담 글' }])}<h1>면담 글</h1><p class="empty-text">이 녹음과 글을 지웠습니다.</p></div>`;
        return;
      }
      root.innerHTML = `<div class="page page--teacher page--paper">
        ${breadcrumb([{ label: '수기 연구', href: '#/admin/paper' }, { label: '녹음 관리', href: '#/admin/paper/recordings' }, { label: `${code} 면담 글` }])}
        <header class="page-intro"><h1>${code} 면담 글</h1>
          <p class="grade-who">${transcriptTag(row)}<span>${escapeHtml(formatDateTime(row.createdAt))}</span><span class="meta">${formatDuration(row.durationMs)}</span></p>
          <nav class="an-nav" aria-label="관련 화면"><a class="button button--ghost button--small" href="${interviewHref(code)}">면담 화면</a></nav></header>
        <section class="panel paper-listen" aria-label="녹음 듣기">
          <div data-audio>${audioPanel(row)}</div>
          <p class="save-status" role="status" data-status>${escapeHtml(message || statusText())}</p>
          <div data-problem>${problem(d)}</div>
        </section>
        ${d ? textPanel(d, row) : `<section class="panel" aria-labelledby="pt-start"><h2 id="pt-start" class="section-title">글로 바꾸기</h2>${startPanel(row)}</section>`}
      </div>`;
      bindPlayers(root);
    }

    function problem(d) {
      if (d?.status === 'conflict') {
        return `${notice('warn', '고친 글을 저장하지 못했습니다', d.error || '다른 화면에서 이 글이 바뀌었습니다.')}<p class="meta">필요하면 지금 화면의 글을 먼저 내려받아 주세요.</p>
          <div class="actions actions--start"><button type="button" class="button button--secondary button--small" data-action="drop">고친 것을 버리고 저장된 글 보기</button></div>`;
      }
      return d?.status === 'error' ? '<div class="actions actions--start"><button type="button" class="button button--secondary button--small" data-action="save">다시 저장</button></div>' : '';
    }

    /** 글을 쓰는 중에 화면을 다시 그리지 않고 저장 표시만 바꾼다 */
    function refreshStatus() {
      const el = root.querySelector('[data-status]');
      if (!el) return;
      el.textContent = message || statusText();
      const box = root.querySelector('[data-problem]');
      const html = problem(transcriptDraft(id));
      if (box.dataset.shown !== html) {
        box.innerHTML = html;
        box.dataset.shown = html;
      }
      const tag = root.querySelector('.grade-who .tag');
      if (tag) tag.outerHTML = transcriptTag(recordingRow(id) ?? {}) || tag.outerHTML;
    }

    /** 듣던 곳과 화면 위치를 지키며 다시 그린다 */
    function redraw(focus = null) {
      const player = root.querySelector('audio');
      const playing = player && !player.paused;
      const y = window.scrollY;
      const open = root.querySelector('details')?.open;
      draw();
      if (player && url) root.querySelector('audio')?.replaceWith(player);
      if (playing && player.isConnected) player.play().catch(() => {});
      const details = root.querySelector('details');
      if (details && open) details.open = true;
      if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
      window.scrollTo(0, y);
    }

    const edit = (patch) => {
      message = '';
      editTranscript(id, patch);
      refreshStatus();
    };
    const change = (segments, focus = null) => {
      edit({ segments });
      redraw(focus);
    };

    async function openAudio() {
      opening = true;
      message = '';
      redraw();
      try {
        const blob = await openPaperRecording(recordingRow(id), (n, all) => {
          const el = root.querySelector('[data-status]');
          if (alive && el) el.textContent = `녹음을 받는 중입니다(${n}/${all}).`;
        });
        if (alive) url = URL.createObjectURL(blob);
      } catch (error) {
        message = error?.message || '녹음을 받지 못했습니다. 다시 눌러 주세요.';
      }
      opening = false;
      if (alive) redraw();
    }

    async function start() {
      const again = Boolean(recordingRow(id)?.transcript);
      if (!window.confirm(again ? `${ASK}\n\n지금 글과 고친 내용은 모두 새 글로 바뀌며 되살릴 수 없습니다.` : ASK)) return;
      message = '';
      const job = transcribeRecording(id);
      redraw();
      try {
        await job;
        message = '글로 바꿨습니다. 들으면서 확인해 주세요.';
      } catch (error) {
        message = error?.message || '글로 바꾸지 못했습니다. 다시 눌러 주세요.';
      }
      if (alive) redraw();
    }

    const onClick = (event) => {
      if (handleAudioSkip(event)) return;
      const button = event.target.closest('[data-action]');
      const action = button?.dataset.action;
      if (!action) return;
      const d = transcriptDraft(id);
      const item = button.closest('[data-i]');
      const i = Number(item?.dataset.i);
      if (action === 'open') openAudio();
      if (action === 'transcribe') start();
      if (action === 'save') saveTranscript(id).then(() => { if (alive) refreshStatus(); });
      if (action === 'drop' && window.confirm('이 탭에서 고치고 저장하지 못한 내용을 버릴까요?')) {
        dropTranscriptDraft(id);
        redraw();
      }
      if (action === 'download' && d) {
        const row = recordingRow(id);
        const head = `${code} 면담 글, 녹음 ${formatDateTime(row.createdAt)}, ${d.done ? '확인 마침' : '확인 전'}`;
        downloadCsv(transcriptText(head, d), recordingFileName({ ...row, pseudonym: code }).replace('면담녹음', '면담글').replace(/\.\w+$/, '.txt'));
      }
      if (!item || !d) return;
      if (action === 'play') {
        const audio = root.querySelector('audio');
        if (audio) {
          audio.currentTime = d.segments[i].at / 1000;
          audio.play().catch(() => {});
        }
      }
      if (action === 'split') {
        const next = splitSegment(d.segments, i, item.querySelector('[data-text]').selectionStart);
        if (next) change(next, `[data-i="${i + 1}"] [data-speaker]`);
        else {
          message = '글 가운데 나눌 곳을 누른 뒤 "나누기"를 눌러 주세요.';
          refreshStatus();
        }
      }
      if (action === 'merge') change(mergeSegment(d.segments, i), `[data-i="${i - 1}"] [data-text]`);
      if (action === 'remove' && window.confirm('이 말을 글에서 뺄까요? 빼면 되살릴 수 없습니다.')) change(d.segments.filter((_, k) => k !== i), `[data-i="${Math.max(0, i - 1)}"] [data-text]`);
    };
    const onInput = (event) => {
      const d = transcriptDraft(id);
      if (!event.target.matches('[data-text]') || !d) return;
      const i = Number(event.target.closest('[data-i]').dataset.i);
      edit({ segments: d.segments.map((s, k) => (k === i ? { ...s, text: event.target.value } : s)) });
    };
    const onChange = (event) => {
      const el = event.target;
      const d = transcriptDraft(id);
      if (!d) return;
      if (el.matches('[data-done]')) edit({ done: el.checked });
      if (el.matches('[data-role]')) {
        edit({ roles: { ...d.roles, [el.dataset.role]: el.value } });
        redraw(`#${el.id}`);
      }
      if (el.matches('[data-speaker]')) {
        const i = Number(el.closest('[data-i]').dataset.i);
        edit({ segments: d.segments.map((s, k) => (k === i ? { ...s, speaker: Number(el.value) } : s)) });
      }
    };
    const onSubmit = (event) => {
      if (!event.target.matches('[data-replace]')) return;
      event.preventDefault();
      const d = transcriptDraft(id);
      const { find, to } = Object.fromEntries(new FormData(event.target));
      const r = replaceText(d.segments, find.trim(), to);
      if (r.count) edit({ segments: r.segments });
      message = r.count ? `${r.count}곳을 바꿨습니다.` : '찾는 말이 없습니다.';
      redraw('#pt-find');
    };
    const onLeave = (event) => {
      if (hasUnsavedText() || isTranscribing(id)) event.preventDefault();
    };

    draw();
    const off = onPaperChange(() => {
      const before = shown;
      const now = state();
      if (now === before) return refreshStatus();
      // 내가 저장해서 글 번호만 바뀐 것은 화면과 같은 글이므로 다시 그리지 않는다
      const [a, b] = [JSON.parse(before), JSON.parse(now)];
      const mine = transcriptDraft(id)?.status === 'saved' || transcriptDraft(id)?.status === 'saving';
      if (mine && a[2] && b[2] && JSON.stringify([...a.slice(0, 2), ...a.slice(3)]) === JSON.stringify([...b.slice(0, 2), ...b.slice(3)])) {
        shown = now;
        return refreshStatus();
      }
      return redraw();
    });
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);
    root.addEventListener('submit', onSubmit);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      alive = false;
      off();
      saveTranscript(id);
      if (url) URL.revokeObjectURL(url);
      root.removeEventListener('click', onClick);
      root.removeEventListener('input', onInput);
      root.removeEventListener('change', onChange);
      root.removeEventListener('submit', onSubmit);
      window.removeEventListener('beforeunload', onLeave);
    };
  });
}
