// 관리자 > 수기 연구 > 녹음 관리 (#/admin/paper/recordings)
// 보관 기한 알림, 모든 면담 녹음의 듣기·내려받기·지우기, 올리지 못한 녹음 다시 올리기. 자동으로 지우지 않는다.
// 파일은 내려받기 링크가 없다. "듣기·내려받기 준비"를 누르면 서버 함수로 받아 이 탭의 메모리에만 둔다.

import { paperTranscriptsCsv } from '../../services/paperInterview.js';
import { retentionUntil } from '../../state/interviewStore.js';
import { deletePaperRecording, listPaperRecordings, openPaperRecording, paperRecordingsInMemory, paperUploading, retryPaperUploads } from '../../state/paperRecordings.js';
import { onPaperChange } from '../../state/paperStore.js';
import { saveTranscript, transcriptRows } from '../../state/paperTranscripts.js';
import { formatDuration, formatSize, recordingFileName, retentionState } from '../../state/recordingStore.js';
import { audioPlayerHtml, bindPlayers, handleAudioSkip } from '../../ui/audioPlayer.js';
import { notice } from '../../ui/components.js';
import { escapeHtml, formatDateTime } from '../../ui/dom.js';
import { deleteQuestion } from './interviewRecorder.js';
import { downloadCsv, paperChrome, withPaper } from './paperParts.js';
import { interviewHref } from './paperStudentParts.js';
import { transcriptHref, transcriptLink, transcriptTag } from './paperTranscriptView.js';

/** 보관 기한 알림: 녹음이 있고 기한이 14일 안이거나 지났을 때 */
function retentionNotice(count) {
  const st = retentionState(retentionUntil());
  if (!count || (st.state !== 'soon' && st.state !== 'over')) return '';
  return st.state === 'over'
    ? notice('warn', `녹음 보관 기한(${retentionUntil()})이 지났습니다`, `수기 연구의 녹음 ${count}개가 남아 있습니다. 필요한 파일을 내려받은 뒤 지우세요.`)
    : notice('eye', `녹음 보관 기한이 ${st.days}일 남았습니다`, `기한(${retentionUntil()})이 지나면 수기 연구의 녹음 ${count}개를 지워야 합니다.`);
}

/** 화면의 [data-retention-alert] 칸에 보관 기한 알림을 채운다 */
export async function fillPaperRetention(root) {
  const html = retentionNotice((await listPaperRecordings()).length);
  const el = root.querySelector('[data-retention-alert]');
  if (el && html) el.innerHTML = `${html}<p><a class="button button--secondary button--small" href="#/admin/paper/recordings">녹음 관리 열기</a></p>`;
}

export function renderPaperRecordings(root) {
  return withPaper(root, '녹음 관리', () => {
    let list = [];
    let inMemory = false;
    let status = '';
    let busy = ''; // 처리하는 중인 녹음 id 또는 'retry'
    let alive = true;
    const urls = new Map(); // 녹음 id → 이 탭에서만 쓰는 주소

    const row = (r, n) => {
      const url = urls.get(r.id);
      const label = `${r.code} 녹음 ${n}`;
      return `<li class="rec__item" data-rec-id="${escapeHtml(r.id)}">
        <p class="rec__meta"><strong>녹음 ${n}</strong>${r.pending ? '<span class="tag tag--warn">올리기 전</span>' : ''}${r.deleting ? '<span class="tag tag--warn">지우는 중에 멈춤</span>' : ''}${transcriptTag(r)}<span>${escapeHtml(formatDateTime(r.createdAt))}</span><span class="meta">${formatDuration(r.durationMs)}, ${formatSize(r.size)}</span></p>
        ${url ? audioPlayerHtml({ url, label: `${label} 듣기`, durationMs: r.durationMs }) : ''}
        <div class="actions actions--start">
          ${url ? `<a class="button button--ghost button--small" href="${url}" download="${escapeHtml(recordingFileName({ ...r, pseudonym: r.code }))}" aria-label="${label} 내려받기">내려받기</a>`
    : r.deleting ? '' : `<button type="button" class="button button--secondary button--small" data-action="open" aria-label="${label} 듣기·내려받기 준비"${busy ? ' disabled' : ''}>${busy === r.id ? '처리하는 중…' : '듣기·내려받기 준비'}</button>`}
          ${transcriptLink(r, label)}
          ${r.transcript ? `<button type="button" class="button button--ghost button--small" data-action="delete-audio" aria-label="${label} 녹음만 지우기"${busy ? ' disabled' : ''}>녹음만 지우기</button>` : ''}
          <button type="button" class="button button--ghost button--small" data-action="delete" aria-label="${label} ${r.transcript ? '녹음과 글 ' : ''}지우기"${busy ? ' disabled' : ''}>${r.transcript ? '녹음과 글 지우기' : '지우기'}</button>
        </div></li>`;
    };

    const textRow = (r) => `<tr data-text-id="${escapeHtml(r.id)}"><th scope="row" class="num"><a href="${interviewHref(r.code)}">${r.code}</a></th>
      <td><a href="${transcriptHref(r.id)}">${escapeHtml(formatDateTime(r.createdAt))}</a></td><td class="num">${formatDuration(r.durationMs)}</td>
      <td>${transcriptTag(r)}</td><td>${r.deleted ? `글만 남음 <button type="button" class="button button--ghost button--small" data-action="delete-text" aria-label="${r.code} 글 지우기"${busy ? ' disabled' : ''}>글 지우기</button>` : '녹음 있음'}</td></tr>`;

    function draw() {
      if (!alive) return;
      const texts = transcriptRows();
      const until = retentionUntil();
      const waiting = list.filter((r) => r.pending).length;
      const groups = new Map();
      [...list].reverse().forEach((r) => groups.set(r.code, [...(groups.get(r.code) ?? []), r]));
      root.innerHTML = `<div class="page page--teacher page--recordings page--paper">
        ${paperChrome('recordings', '수기 연구의 면담 녹음을 듣고, 내려받고, 지웁니다. 관리자만 볼 수 있고 앱 수업의 녹음과 따로 보관합니다.')}
        <section class="panel" aria-labelledby="pr-until">
          <h2 id="pr-until" class="section-title">보관 기한</h2>
          <p>보관 기한: <strong>${until ? escapeHtml(until) : '정하지 않음'}</strong> <span class="meta"><a href="#/admin/ethics">관리자 설정 &gt; 연구 윤리</a>에서 정하며 앱 수업의 녹음과 함께 씁니다.</span></p>
          ${retentionNotice(list.length) || `<p class="meta">${until ? '기한 14일 전부터 면담 화면과 이 화면에 알림이 나옵니다.' : '기한을 정하면 14일 전부터 면담 화면과 이 화면에 알림이 나옵니다.'} 자동으로 지우지는 않습니다.</p>`}
        </section>
        <section class="panel" aria-labelledby="pr-list">
          <div class="section-head"><h2 id="pr-list" class="section-title">녹음 ${list.length}개</h2>
            ${waiting ? `<button type="button" class="button button--primary button--small" data-action="retry"${busy ? ' disabled' : ''}>${busy === 'retry' ? '올리는 중…' : `올리지 못한 녹음 ${waiting}개 다시 올리기`}</button>` : ''}</div>
          ${waiting ? notice('warn', `서버에 올리지 못한 녹음이 ${waiting}개 있습니다`, inMemory ? '이 브라우저에는 오래 저장할 수 없어 이 탭에만 있습니다. 탭을 닫거나 새로 고치기 전에 올리거나 내려받아 주세요.' : '지금은 이 기기에만 있습니다. 브라우저의 데이터를 지우기 전에 다시 올려 주세요.') : ''}
          ${list.length ? `<p class="meta">모두 ${formatDuration(list.reduce((s, r) => s + (r.durationMs ?? 0), 0))}, ${formatSize(list.reduce((s, r) => s + (r.size ?? 0), 0))}입니다. 내려받은 파일에도 목소리와 말한 이름이 그대로 들어 있으니 안전하게 보관해 주세요.</p>
            ${[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([code, own]) => `<h3 class="an-sub"><a href="${interviewHref(code)}">${code}</a></h3><ul class="rec__list">${own.map((r, i) => row(r, i + 1)).join('')}</ul>`).join('')}`
    : '<p class="empty-text">저장된 녹음이 없습니다. 면담 대상으로 정한 학생의 면담 화면에서 동의를 모두 표시하면 녹음할 수 있습니다.</p>'}
          <p class="save-status" role="status" data-rec-status>${escapeHtml(status)}</p>
        </section>
        <section class="panel" aria-labelledby="pr-texts">
          <div class="section-head"><h2 id="pr-texts" class="section-title">면담 글 ${texts.length}개</h2>
            ${texts.length ? '<button type="button" class="button button--secondary button--small" data-action="texts-csv">면담 글 CSV</button>' : ''}</div>
          ${texts.length ? `<div class="table-wrap" role="region" aria-labelledby="pr-texts" tabindex="0"><table class="data-table">
            <thead><tr><th scope="col">연구 번호</th><th scope="col">녹음한 때</th><th scope="col">길이</th><th scope="col">확인</th><th scope="col">녹음</th></tr></thead>
            <tbody>${texts.map(textRow).join('')}</tbody></table></div>
            <p class="meta">보관 기한이 지나면 녹음만 지우고 글은 남길 수 있습니다. 글에 이름이 남아 있지 않은지 먼저 확인해 주세요.</p>` : '<p class="empty-text">아직 글로 바꾼 녹음이 없습니다. 서버에 올린 녹음에서 "글로 바꾸기"를 눌러 주세요.</p>'}
        </section>
      </div>`;
      bindPlayers(root);
    }

    const textState = (r) => (r.transcript ? `t${r.transcript.doneAt ? 1 : 0}` : '');
    const signature = (rows) => rows.map((r) => `${r.id}${r.pending ? 'p' : ''}${r.deleting ? 'd' : ''}${textState(r)}`).join();
    let textsShown = '';
    async function load(force = false) {
      const [next, memory] = [await listPaperRecordings(), await paperRecordingsInMemory()];
      const texts = signature(transcriptRows());
      if (!alive || (!force && signature(next) === signature(list) && texts === textsShown)) return; // 듣는 중인 녹음이 끊기지 않게 바뀌었을 때만 다시 그린다
      list = next;
      textsShown = texts;
      inMemory = memory;
      [...urls.keys()].filter((id) => !list.some((r) => r.id === id)).forEach((id) => {
        URL.revokeObjectURL(urls.get(id));
        urls.delete(id);
      });
      draw();
    }

    async function work(id, job) {
      busy = id;
      status = '';
      draw();
      try {
        status = await job();
      } catch (error) {
        status = error?.message || '처리하지 못했습니다. 다시 해 주세요.';
      }
      busy = '';
      await load(true);
    }

    const onClick = (event) => {
      if (handleAudioSkip(event)) return;
      const action = event.target.closest('[data-action]')?.dataset.action;
      const rec = list.find((r) => r.id === event.target.closest('[data-rec-id]')?.dataset.recId);
      if (action === 'retry') work('retry', async () => (await retryPaperUploads() ? '모두 올렸습니다.' : '아직 올리지 못한 녹음이 있습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'));
      if (action === 'open' && rec) {
        work(rec.id, async () => {
          const blob = await openPaperRecording(rec, (n, all) => {
            const el = root.querySelector('[data-rec-status]');
            if (el) el.textContent = `녹음을 받는 중입니다(${n}/${all}).`;
          });
          if (!alive) return '';
          urls.set(rec.id, URL.createObjectURL(blob));
          return '이제 듣거나 내려받을 수 있습니다.';
        });
      }
      const keepText = action === 'delete-audio';
      if ((action === 'delete' || keepText) && rec && window.confirm(deleteQuestion(`${rec.code}의 이`, rec, keepText))) {
        work(rec.id, async () => {
          await deletePaperRecording(rec, keepText);
          return keepText ? '녹음을 지우고 글은 남겼습니다.' : '지웠습니다.';
        });
      }
      const text = transcriptRows().find((r) => r.id === event.target.closest('[data-text-id]')?.dataset.textId);
      if (action === 'delete-text' && text && window.confirm(`${text.code}의 이 면담 글을 지울까요? 녹음도 이미 지워서 되살릴 수 없습니다.`)) {
        work(text.id, async () => {
          await deletePaperRecording(text);
          return '글을 지웠습니다.';
        });
      }
      if (action === 'texts-csv') {
        work('csv', async () => {
          const saved = await Promise.all(transcriptRows().map((r) => saveTranscript(r.id)));
          if (!saved.every(Boolean)) throw new Error('아직 저장하지 못한 글이 있습니다. 글 화면에서 먼저 저장해 주세요.');
          downloadCsv(paperTranscriptsCsv(transcriptRows()), '수기연구-면담글.csv');
          return '';
        });
      }
    };
    const onLeave = (event) => {
      if (paperUploading() || (inMemory && list.some((r) => r.pending))) event.preventDefault();
    };

    draw();
    load();
    const off = onPaperChange(() => { if (!busy) load(); });
    root.addEventListener('click', onClick);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      alive = false;
      off();
      urls.forEach((u) => URL.revokeObjectURL(u));
      root.removeEventListener('click', onClick);
      window.removeEventListener('beforeunload', onLeave);
    };
  });
}
