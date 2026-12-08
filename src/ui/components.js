// 여러 화면에서 함께 쓰는 마크업 조각

import { usesServerAi } from '../state/aiStore.js';
import { escapeHtml, formatTime } from './dom.js';
import { prettyPowers } from './powers.js';
import { icons } from './icons.js';
import { statementHtml } from './mathText.js';
import { getMethod } from '../data/methods.js';

/**
 * 앱식 뒤로 가기 줄. crumbs: [{ label, href? }] — 마지막 항목이 현재 화면.
 * 화면에는 바로 위 단계로 가는 버튼 하나만 보이고, 전체 경로는 화면 읽기 프로그램에 전달한다.
 */
export function breadcrumb(crumbs) {
  const parent = [...crumbs.slice(0, -1)].reverse().find((crumb) => crumb.href);
  const trail = crumbs.map((crumb) => crumb.label).join(', ');
  return `<nav class="backbar" aria-label="현재 위치">
    ${parent ? `<a class="backbar__link" href="${parent.href}">${icons.chevronLeft}<span>${escapeHtml(parent.label)}</span></a>` : ''}
    <span class="visually-hidden">현재 위치: ${escapeHtml(trail)}</span>
  </nav>`;
}

export function methodTag(methodId) {
  return `<span class="tag">${escapeHtml(getMethod(methodId).shortLabel)}</span>`;
}

export function difficultyTag(difficulty) {
  return `<span class="tag tag--difficulty">난이도 ${escapeHtml(difficulty)}</span>`;
}

export function propositionBlock(problem) {
  const method = getMethod(problem.method);
  return `<div class="proposition-wrap"><section class="proposition" aria-label="명제">
    <p class="proposition__label">명제</p>
    <p class="proposition__statement">${statementHtml(problem.statement)}</p>
    <ul class="proposition__meta" aria-label="명제 정보">
      <li class="tag tag--strong">${escapeHtml(method.label)}</li>
      <li class="tag">${escapeHtml(method.course)}</li>
      <li class="tag tag--difficulty">난이도 ${escapeHtml(problem.difficulty)}</li>
    </ul>
  </section></div>`;
}

const NOTICE_ICONS = { info: icons.info, warn: icons.alert, success: icons.check, lock: icons.lock, eye: icons.eye, eyeOff: icons.eyeOff };

export function notice(kind, title, body, { iconName = kind } = {}) {
  return `<div class="notice notice--${kind}" role="note">
    <span class="notice__icon">${NOTICE_ICONS[iconName] ?? icons.info}</span>
    <div class="notice__body">
      <p class="notice__title">${escapeHtml(title)}</p>
      ${body ? `<p>${escapeHtml(body)}</p>` : ''}
    </div>
  </div>`;
}

export function stepHeading(number, title, description = '') {
  return `<h2 id="step-heading" class="step-title" tabindex="-1"><span class="step-title__num">${number}단계</span> ${escapeHtml(title)}</h2>
    ${description ? `<p class="step-desc">${escapeHtml(description)}</p>` : ''}`;
}

/** 증명 등 여러 줄 텍스트를 그대로 보여 준다(줄바꿈 유지). */
export function proofText(text, { emptyText = '작성한 내용이 없습니다.' } = {}) {
  return text?.trim()
    ? `<div class="proof-text">${escapeHtml(text)}</div>`
    : `<p class="empty-text">${escapeHtml(emptyText)}</p>`;
}

export function mockAiNote(text = '프로토타입: AI 점검은 실제 AI가 아니라 예시 규칙으로 동작합니다. 각 단계의 핵심(식의 꼴, 근거, 결론)이 드러나면 문자나 표현이 달라도 인정하지만, 예시와 아주 다른 방식으로 쓴 증명은 알아보지 못할 수 있습니다.', serverText = '') {
  // 서버 모드(5-3): 증명 연습도 실제 AI가 점검한다
  if (usesServerAi()) {
    return `<p class="note-chip">${icons.info}<span>AI에 보내는 글은 외부 AI 서비스로 전송돼요. 이름이나 연락처는 넣지 마세요.</span></p>
    <details class="proto-note">
    <summary>${icons.info}<span>AI 점검 안내</span></summary>
    <p>${escapeHtml(serverText || 'AI가 점검합니다. 표현이나 문자가 예시와 달라도 올바르면 인정하고, 계산·전개나 짝수·홀수의 꼴처럼 수학적으로 틀린 곳은 짚어 줍니다. AI도 틀릴 수 있으니 이상하다고 생각되면 선생님께 물어보세요.')}</p>
  </details>`;
  }
  return `<details class="proto-note">
    <summary>${icons.info}<span>프로토타입 AI 안내</span></summary>
    <p>${escapeHtml(text)}</p>
  </details>`;
}

/** 대화 목록. prettyAi: AI 글의 거듭제곱을 위 첨자로(학생 화면만. 교사 화면은 원문 그대로) */
export function chatMessages(messages, { pending = false, prettyAi = false } = {}) {
  if (!messages.length && !pending) {
    return '<li class="chat__empty">아직 대화가 없습니다.</li>';
  }
  const items = messages.map((message) => {
    const who = message.role === 'ai' ? 'AI 도우미' : '나';
    return `<li class="chat__msg chat__msg--${message.role}">
      <p class="chat__who">${who} <time datetime="${escapeHtml(message.at)}">${formatTime(message.at)}</time></p>
      <div class="chat__body">${escapeHtml(prettyAi && message.role === 'ai' ? prettyPowers(message.text) : message.text)}</div>
    </li>`;
  });
  if (pending) {
    items.push(`<li class="chat__msg chat__msg--ai is-pending">
      <p class="chat__who">AI 도우미</p>
      <div class="chat__body">응답을 작성하고 있습니다…</div>
    </li>`);
  }
  return items.join('');
}

export function renderNotFound(root) {
  root.innerHTML = `<div class="page" data-not-found>
    <h1>화면을 찾을 수 없습니다</h1>
    <p>주소가 바뀌었거나 없는 화면입니다.</p>
    <p><a class="button button--secondary" href="#/">처음 화면으로</a></p>
  </div>`;
}
