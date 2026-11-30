// 수기 연구 화면들이 함께 쓰는 것: 머리, 불러오기, 채점 목록 조건과 순서

import { PAPER_STAGES } from '../../data/paperStudy.js';
import { isConfirmed, isGraded, loadPaper, openUncertain, paperItems, paperReady } from '../../state/paperStore.js';
import { readJson, writeJson } from '../../state/storage.js';
import { breadcrumb, notice } from '../../ui/components.js';
import { escapeHtml } from '../../ui/dom.js';
import { settingsTabs } from '../../ui/settingsTabs.js';

const TABS = [
  { id: 'home', label: '확인·채점', href: '#/admin/paper' },
  { id: 'blind', label: '블라인드 채점', href: '#/admin/paper/blind' },
  { id: 'chats', label: 'AI 대화', href: '#/admin/paper/chats' },
  { id: 'students', label: '학생별 결과', href: '#/admin/paper/students' },
  { id: 'analysis', label: '연구 분석', href: '#/admin/paper/analysis' },
  { id: 'interviews', label: '면담', href: '#/admin/paper/interviews' },
  { id: 'recordings', label: '녹음 관리', href: '#/admin/paper/recordings' },
  { id: 'design', label: '설계 근거', href: '#/admin/paper/design' },
];

export const SAVE_TEXT = { idle: '', saving: '저장하는 중…', saved: '저장했어요', error: '저장하지 못했어요. 이 화면을 닫지 말고 인터넷 연결을 확인해 주세요.' };

export function downloadCsv(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const paperChrome = (tab, lead) => `${breadcrumb([{ label: '관리자 보드', href: '#/admin' }, { label: '수기 연구' }])}
  <header class="page-intro"><h1>수기 연구</h1><p class="lead">${escapeHtml(lead)}</p></header>
  ${settingsTabs(TABS, tab, '수기 연구')}`;

/** 자료를 받은 뒤 draw를 부른다. 못 받으면 까닭과 다시 시도 버튼을 보여 준다. 화면을 떠나면 부르지 않는다 */
export function withPaper(root, title, draw) {
  let alive = true;
  let cleanup = null;
  const start = () => {
    if (paperReady()) {
      cleanup = draw() ?? null;
      return;
    }
    root.innerHTML = `<div class="page page--teacher"><h1>${escapeHtml(title)}</h1><p class="meta" role="status">수기 자료를 불러오는 중…</p></div>`;
    loadPaper().then(() => { if (alive) cleanup = draw() ?? null; }, (error) => {
      if (!alive) return;
      root.innerHTML = `<div class="page page--teacher">${breadcrumb([{ label: '관리자 보드', href: '#/admin' }, { label: '수기 연구' }])}
        <h1>${escapeHtml(title)}</h1>
        ${notice('warn', '수기 자료를 불러오지 못했어요', error?.message ?? '')}
        <div class="actions actions--start"><button type="button" class="button button--secondary" data-paper-retry>다시 시도</button></div></div>`;
      root.querySelector('[data-paper-retry]').addEventListener('click', start);
    });
  };
  start();
  return () => {
    alive = false;
    cleanup?.();
  };
}

// ── 목록 조건(이 브라우저에 기억) ──
const KEY = 'checkyourprove.prototype.paperFilter';
const DEFAULTS = { class: 'all', stage: 'all', prop: 'all', state: 'todo', sort: 'prop' };
const options = (list) => [{ id: 'all', label: '전체' }, ...list];
export const FILTERS = [
  { key: 'class', label: '반', options: options([{ id: '9', label: '9반' }, { id: '10', label: '10반' }]) },
  { key: 'stage', label: '차시', options: options(PAPER_STAGES.map((s) => ({ id: String(s.n), label: s.short }))) },
  { key: 'prop', label: '명제', options: options([1, 2, 3].map((n) => ({ id: String(n), label: `명제 ${n}` }))) },
  {
    key: 'state', label: '보기', options: [
      { id: 'todo', label: '아직 안 끝난 것' }, { id: 'grade', label: '채점할 것' }, { id: 'confirm', label: '답을 확인할 것' },
      { id: 'check', label: '판독이 애매한 것' }, { id: 'done', label: '모두 끝난 것' }, { id: 'all', label: '전체' },
    ],
  },
  { key: 'sort', label: '순서', options: [{ id: 'prop', label: '같은 명제끼리' }, { id: 'student', label: '학생별' }] },
];

export function getFilter() {
  const saved = readJson(KEY, {}) ?? {};
  return Object.fromEntries(FILTERS.map((f) => [f.key, f.options.some((o) => o.id === saved[f.key]) ? saved[f.key] : DEFAULTS[f.key]]));
}
export const setFilter = (patch) => writeJson(KEY, { ...getFilter(), ...patch });

const STATE_TESTS = {
  todo: (id) => !isGraded(id) || !isConfirmed(id),
  grade: (id) => !isGraded(id),
  confirm: (id) => !isConfirmed(id),
  check: (id) => openUncertain(id).length > 0,
  done: (id) => isGraded(id) && isConfirmed(id),
  all: () => true,
};
export const inFilter = (item, f = getFilter()) => (f.class === 'all' || String(Number(item.class)) === f.class)
  && (f.stage === 'all' || String(item.stage) === f.stage)
  && (f.prop === 'all' || String(item.prop) === f.prop)
  && STATE_TESTS[f.state](item.id);

/** 지금 조건에 맞는 항목을 채점 순서로. keep: 조건에서 빠졌어도 남겨 둘 항목(지금 보고 있는 것) */
export function paperQueue(keep = null) {
  const f = getFilter();
  const list = paperItems().filter((i) => i.id === keep || inFilter(i, f));
  return f.sort === 'student' ? list : list.sort((a, b) => a.prop - b.prop || a.stage - b.stage || a.code.localeCompare(b.code));
}

export const reviewHref = (id) => `#/admin/paper/${id}`;
