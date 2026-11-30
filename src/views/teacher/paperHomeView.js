// 관리자 > 수기 연구 > 확인·채점 목록 (#/admin/paper)
// 학생(연구 번호) × 차시 × 명제 표에서 어디까지 했는지 보고, 조건을 골라 이어서 확인·채점한다. CSV 내려받기.

import { PAPER_STAGES } from '../../data/paperStudy.js';
import { paperCsv, ratingsCsv } from '../../services/paperAnalysis.js';
import { isConfirmed, isGraded, onPaperChange, openUncertain, paperItems } from '../../state/paperStore.js';
import { statTiles } from '../../ui/charts.js';
import { escapeHtml } from '../../ui/dom.js';
import { downloadCsv, FILTERS, getFilter, inFilter, paperChrome, paperQueue, reviewHref, setFilter, withPaper } from './paperParts.js';

const STATES = {
  done: { mark: '●', text: '모두 끝남' },
  graded: { mark: '◐', text: '채점만 끝남' },
  confirmed: { mark: '◑', text: '답 확인만 끝남' },
  todo: { mark: '○', text: '시작 전' },
};
const stateOf = (id) => {
  const g = isGraded(id);
  const c = isConfirmed(id);
  return g && c ? 'done' : g ? 'graded' : c ? 'confirmed' : 'todo';
};

export function renderPaperHome(root) {
  return withPaper(root, '수기 연구', () => {
    const draw = (focusName = null) => {
      const items = paperItems();
      const filter = getFilter();
      const queue = paperQueue();
      const byStudent = new Map();
      items.forEach((i) => byStudent.set(i.code, [...(byStudent.get(i.code) ?? []), i]));
      const count = (test) => items.filter((i) => test(i.id)).length;
      const uncertain = count((id) => openUncertain(id).length > 0);
      const rows = [...byStudent].map(([code, own]) => `<tr>
          <th scope="row" class="num"><a href="#/admin/paper/students/${escapeHtml(code)}" title="${escapeHtml(code)} 학생의 결과 보기">${escapeHtml(code)}</a></th>
          <td>${Number(own[0].class)}반</td>
          ${PAPER_STAGES.map((s) => [1, 2, 3].map((prop) => {
            const item = own.find((i) => i.stage === s.n && i.prop === prop);
            if (!item) return `<td class="paper-cell" title="제출하지 않음"><span class="meta" aria-label="${s.short} 명제 ${prop}: 제출하지 않음">–</span></td>`;
            const state = STATES[stateOf(item.id)];
            const check = openUncertain(item.id).length > 0;
            const text = `${code} ${s.short} 명제 ${prop}: ${state.text}${check ? ', 애매한 판독 있음' : ''}`;
            return `<td class="paper-cell${inFilter(item, filter) ? '' : ' is-out'}"><a class="paper-cell__link" href="${reviewHref(item.id)}" data-state="${stateOf(item.id)}" aria-label="${escapeHtml(text)}" title="${escapeHtml(text)}"><span aria-hidden="true">${state.mark}</span>${check ? '<span class="paper-cell__check" aria-hidden="true">!</span>' : ''}</a></td>`;
          }).join('')).join('')}
        </tr>`).join('');
      root.innerHTML = `<div class="page page--teacher page--paper">
        ${paperChrome('home', '손글씨 원본과 판독한 답을 나란히 보며 확인하고 증명을 채점합니다. 이 화면과 자료는 관리자만 볼 수 있습니다.')}
        ${statTiles([
          { label: '모두 끝남', value: `${count((id) => isGraded(id) && isConfirmed(id))} / ${items.length}`, sub: `학생 ${byStudent.size}명의 활동지` },
          { label: '증명 채점', value: `${count(isGraded)}개`, sub: `남은 것 ${items.length - count(isGraded)}개` },
          { label: '답 확인', value: `${count(isConfirmed)}개`, sub: `남은 것 ${items.length - count(isConfirmed)}개` },
          { label: '판독이 애매한 것', value: `${uncertain}개`, sub: '확인하면 줄어듭니다' },
        ])}
        <section class="panel" aria-labelledby="pp-queue">
          <h2 id="pp-queue" class="section-title">이어서 하기</h2>
          <form class="paper-filter" data-paper-filter>${FILTERS.map((f) => `<div class="field">
            <label class="field__label" for="pf-${f.key}">${f.label}</label>
            <select class="field__select" id="pf-${f.key}" name="${f.key}">${f.options.map((o) => `<option value="${o.id}"${o.id === filter[f.key] ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select>
          </div>`).join('')}</form>
          <div class="actions actions--start">
            ${queue.length ? `<a class="button button--primary" href="${reviewHref(queue[0].id)}">${queue.length}개 시작하기</a>` : '<p class="empty-text">조건에 맞는 활동지가 없습니다.</p>'}
          </div>
        </section>
        <section class="panel" aria-labelledby="pp-table">
          <div class="section-head"><h2 id="pp-table" class="section-title">학생별 진행</h2>
            <div class="actions actions--start"><button type="button" class="button button--secondary button--small" data-action="csv">활동지 CSV</button>
              <button type="button" class="button button--secondary button--small" data-action="csv-ratings">채점자별 점수 CSV</button></div></div>
          <ul class="paper-legend" aria-label="표시 설명">${Object.entries(STATES).map(([k, s]) => `<li><span class="paper-legend__mark" data-state="${k}" aria-hidden="true">${s.mark}</span>${s.text}</li>`).join('')}<li><span class="paper-cell__check" aria-hidden="true">!</span>애매한 판독</li><li>– 제출하지 않음</li></ul>
          <div class="table-wrap" role="region" aria-labelledby="pp-table" tabindex="0"><table class="data-table data-table--compact paper-table">
            <thead><tr><th scope="col" rowspan="2">연구 번호</th><th scope="col" rowspan="2">반</th>${PAPER_STAGES.map((s) => `<th scope="colgroup" colspan="3">${s.label}</th>`).join('')}</tr>
              <tr>${PAPER_STAGES.map((s) => [1, 2, 3].map((p) => `<th scope="col" aria-label="${s.short} 명제 ${p}">${p}</th>`).join('')).join('')}</tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
          <p class="meta">연구 번호를 누르면 그 학생의 결과를 모아 볼 수 있습니다. 흐리게 보이는 칸은 위에서 고른 조건에 맞지 않는 활동지입니다. CSV에는 이름과 학번이 없고 연구 번호만 들어갑니다.</p>
        </section>
      </div>`;
      if (focusName) root.querySelector(`[name="${focusName}"]`)?.focus();
    };
    const onChange = (event) => {
      if (!event.target.closest('[data-paper-filter]')) return;
      setFilter({ [event.target.name]: event.target.value });
      const y = window.scrollY;
      draw(event.target.name);
      window.scrollTo(0, y);
    };
    const onClick = (event) => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'csv') downloadCsv(paperCsv(paperItems()), '수기연구-활동지.csv');
      if (action === 'csv-ratings') downloadCsv(ratingsCsv(paperItems()), '수기연구-채점자별-점수.csv');
    };
    draw();
    root.addEventListener('change', onChange);
    root.addEventListener('click', onClick);
    // 다른 창에서 채점했을 때: 고르는 중이 아니면 다시 그린다
    const off = onPaperChange(() => {
      if (root.contains(document.activeElement) && document.activeElement.matches('select')) return;
      const y = window.scrollY;
      const x = root.querySelector('.table-wrap')?.scrollLeft ?? 0;
      draw();
      root.querySelector('.table-wrap').scrollLeft = x;
      window.scrollTo(0, y);
    });
    return () => {
      off();
      root.removeEventListener('change', onChange);
      root.removeEventListener('click', onClick);
    };
  });
}
