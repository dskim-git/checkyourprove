// 내 기록 보기: 내 학습(6-3: 다음에 할 활동, 최근 7일 활동, 다시 해 볼 활동), 증명법별 인증 현황, 최근 활동, AI와 탐구하기 기록

import { isFirebase } from '../state/appMode.js';
import { getMethod } from '../data/methods.js';
import { openMethods } from '../state/methodAvailability.js';
import { LEVELS, getLevel } from '../data/levels.js';
import { getProblem } from '../data/problems/index.js';
import { RESEARCH_STAGES } from '../data/research.js';
import { getClassroom } from '../state/classroomStore.js';
import { clearAllAttempts } from '../state/attemptStore.js';
import { findStage, resetResearch, stageStatus } from '../state/researchStore.js';
import { formatActive } from './research/stageView.js';
import { levelStates } from '../state/practiceProgress.js';
import { openAttempts, passedCount, streak } from '../state/motivation.js';
import { nextActivity, retryActivities, WEEK_DAYS, weekActivity } from '../state/myLearning.js';
import { bindChartTips, columns } from '../ui/charts.js';
import { escapeHtml, formatDateTime } from '../ui/dom.js';
import { icons } from '../ui/icons.js';
import { breadcrumb } from '../ui/components.js';
import { levelMeter, practiceHref, statusBadge } from './practice/practiceParts.js';
import { methodBadge, tierPips } from '../ui/badges.js';
import { MAX_TIER, tierOf } from '../data/badges.js';


function attemptStatus(attempt) {
  const score = attempt.score != null ? ` ${attempt.score}점` : '';
  if (attempt.status === 'passed') return { state: 'passed', label: `통과${score}` };
  if (attempt.status === 'ended') return { state: 'ended', label: `미통과${score}` };
  return { state: 'progress', label: attempt.passedAt ? '다시 푸는 중 (통과 기록 있음)' : '진행 중' };
}

const NEXT_REASON = {
  continue: () => '하던 활동이 있어요. 이어서 해 보세요.',
  near: (n) => `명제 ${n.remaining}개만 더 통과하면 이 단계가 인증돼요.`,
  easy: () => '이 증명법에서 아직 인증하지 않은 가장 쉬운 단계예요.',
  start: () => '처음이라면 여기서 시작해 보세요.',
};

function nextCard(next) {
  if (next.kind === 'waiting') return '<p class="empty-text">통과한 활동을 서버가 확인하는 중이에요. 확인되면 인증에 들어가요.</p>';
  if (next.kind === 'done') return '<p class="empty-text">지금 할 수 있는 단계를 모두 인증했어요. 풀어 본 명제를 다시 풀며 복습해 보세요.</p>';
  return `<a class="continue-card" data-next="${next.kind}" href="${practiceHref(next.method.id, next.level.id, next.problem.id)}">
    <span class="continue-card__play">${icons.play}</span>
    <span class="continue-card__body">
      <span class="continue-card__label">${escapeHtml(NEXT_REASON[next.kind](next))}</span>
      <span class="continue-card__title">${escapeHtml(next.problem.title)}</span>
      <span class="continue-card__meta">${escapeHtml(next.method.label)}, ${next.index + 1}단계 ${escapeHtml(next.level.title)}</span>
    </span>
  </a>`;
}

function weekChart() {
  const days = weekActivity();
  const sum = (key) => days.reduce((t, d) => t + d[key], 0);
  const done = sum('done');
  if (!done) return `<p class="empty-text">최근 ${WEEK_DAYS}일 동안 끝낸 활동이 없어요.</p>`;
  return `<p class="meta">끝낸 활동 ${done}개, 그중 통과 ${sum('passed')}개예요. 끝내지 않은 활동은 세지 않고, 같은 활동을 다시 끝내면 또 세요.</p>
    ${columns({
      title: '날짜마다 끝낸 활동',
      subTitle: '통과',
      bins: days.map((d) => {
        const full = d.date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
        return {
          label: d.today ? '오늘' : d.date.toLocaleDateString('ko-KR', { weekday: 'short' }),
          full,
          count: d.done,
          sub: d.done ? `통과 ${d.passed}` : '',
          tip: `${full}: 끝낸 활동 ${d.done}개, 통과 ${d.passed}개`,
        };
      }),
    })}`;
}

/** 내 학습(6-3): 맨 위 칸 */
function learningSection() {
  const next = nextActivity();
  const retry = retryActivities(next);
  return `<section class="panel my-learning" aria-labelledby="learning-heading" data-my-learning>
    <h2 id="learning-heading" class="section-title">내 학습</h2>
    <div class="my-learning__part">
      <h3 class="an-sub">다음에 할 활동</h3>
      ${nextCard(next)}
    </div>
    <div class="my-learning__part" data-week>
      <h3 class="an-sub">최근 ${WEEK_DAYS}일 활동</h3>
      ${weekChart()}
    </div>
    ${retry.length ? `<div class="my-learning__part" data-retry>
      <h3 id="retry-heading" class="an-sub">다시 해 볼 활동</h3>
      <p class="meta">끝냈지만 아직 통과하지 못한 활동이에요.</p>
      <ul class="record-list" aria-labelledby="retry-heading">${retry.map(recordItem).join('')}</ul>
    </div>` : ''}
  </section>`;
}

/** 활동 기록 한 줄(증명 연습 기록과 다시 해 볼 활동이 함께 쓴다) */
function recordItem(attempt) {
  const problem = getProblem(attempt.problemId);
  const level = getLevel(attempt.levelId);
  if (!problem || !level) return '';
  return `<li>
        <a class="record" href="${practiceHref(attempt.method, attempt.levelId, attempt.problemId)}">
          <span class="record__main">
            <span class="record__title">${escapeHtml(problem.title)}</span>
            <span class="record__meta">${escapeHtml(getMethod(attempt.method).shortLabel)}, ${LEVELS.indexOf(level) + 1}단계 ${escapeHtml(level.title)}</span>
            <time class="record__time" datetime="${escapeHtml(attempt.updatedAt)}">${escapeHtml(formatDateTime(attempt.updatedAt))}</time>
          </span>
          ${statusBadge(attemptStatus(attempt))}
          <span class="visually-hidden">보기</span>
        </a>
      </li>`;
}

function summary() {
  const { days } = streak();
  return `<ul class="stat-strip" aria-label="나의 학습 현황">
    <li class="stat stat--streak${days > 0 ? ' is-on' : ''}"><span class="stat__icon">${icons.flame}</span><span class="stat__value num">${days}<span class="stat__unit">일</span></span><span class="stat__label">연속 학습</span></li>
    <li class="stat"><span class="stat__icon">${icons.check}</span><span class="stat__value num">${passedCount()}<span class="stat__unit">개</span></span><span class="stat__label">통과한 활동</span></li>
    <li class="stat"><span class="stat__icon">${icons.records}</span><span class="stat__value num">${openAttempts().length}<span class="stat__unit">개</span></span><span class="stat__label">활동 기록</span></li>
  </ul>`;
}

export function renderRecords(root) {
  const draw = () => {
    const certRows = openMethods().map((method) => {
      const states = levelStates(method.id);
      const certified = states.filter((s) => s.certified).length;
      const tier = tierOf(certified);
      const next = certified < MAX_TIER ? tierOf(certified + 1) : null;
      return `<li class="cert-row">
        <div class="cert-row__main cert-row__main--badge">
          ${methodBadge(method.id, certified, { size: 'md' })}
          <div>
            <p class="cert-row__title">${escapeHtml(method.label)}</p>
            <p class="cert-row__count">${certified ? `<strong>${escapeHtml(tier.name)} 배지</strong>` : '아직 배지 없음'} · 인증 <span class="num">${certified} / ${LEVELS.length}</span></p>
            <p class="cert-row__count">${next ? `다음: ${escapeHtml(next.name)}` : '모든 등급 달성!'}</p>
          </div>
        </div>
        ${levelMeter(states)}
        <a class="button button--secondary button--small" href="${practiceHref(method.id)}">연습하기<span class="visually-hidden">: ${escapeHtml(method.label)}</span></a>
      </li>`;
    }).join('');

    const attempts = openAttempts().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const rows = attempts.map(recordItem).join('');

    const classroom = getClassroom();
    const researchRows = RESEARCH_STAGES.map((stage) => {
      const status = stageStatus(stage.n, classroom);
      const record = findStage(stage.n);
      if (!record) return '';
      const meta = record.submittedAt
        ? `제출 ${escapeHtml(formatDateTime(record.submittedAt))}, 작업 시간 ${formatActive(record.activeMs)}`
        : `시작 ${escapeHtml(formatDateTime(record.startedAt))}, 작업 시간 ${formatActive(record.activeMs)}`;
      return `<li>
        <a class="record" href="#/research/${stage.n}">
          <span class="record__main">
            <span class="record__title">${stage.n}단계 ${escapeHtml(stage.title)}</span>
            <span class="record__meta">${meta}</span>
          </span>
          <span class="status status--${status.state === 'submitted' ? 'passed' : 'progress'}">${status.state === 'submitted' ? icons.done : icons.progress}<span>${escapeHtml(status.state === 'submitted' ? '제출 완료' : '진행 중')}</span></span>
          <span class="visually-hidden">보기</span>
        </a>
      </li>`;
    }).join('');
    const researchLine = researchRows
      ? `<ul class="record-list">${researchRows}</ul>`
      : '<p class="empty-text">아직 기록이 없습니다. <a href="#/research">AI와 탐구하기</a>에서 시작해 보세요.</p>';

    root.innerHTML = `<div class="page">
      ${breadcrumb([{ label: '홈', href: '#/' }, { label: '내 기록' }])}
      <header class="page-intro">
        <h1>내 기록</h1>
        <p class="lead">증명법별 인증 현황과 지금까지 한 활동을 확인합니다.</p>
      </header>
      ${learningSection()}
      ${summary()}

      <section class="panel" aria-labelledby="cert-heading">
        <h2 id="cert-heading" class="section-title">증명법별 인증 배지</h2>
        <ul class="cert-list">${certRows}</ul>
      </section>

      <section class="panel" aria-labelledby="recent-heading">
        <h2 id="recent-heading" class="section-title">증명 연습 기록</h2>
        ${rows
          ? `<ul class="record-list" aria-labelledby="recent-heading">${rows}</ul>`
          : '<p class="empty-text">아직 증명 연습 기록이 없습니다. <a href="#/practice">증명 연습하기</a>에서 첫 활동을 시작해 보세요.</p>'}
      </section>

      <section class="panel" aria-labelledby="research-record-heading">
        <h2 id="research-record-heading" class="section-title">AI와 탐구하기 기록</h2>
        ${researchLine}
      </section>

      ${isFirebase ? '' : `<details class="disclosure proto-tools">
        <summary>프로토타입 도구</summary>
        <p class="disclosure__note">기록은 이 브라우저에만 임시로 보관됩니다.</p>
        <button type="button" class="button button--ghost" data-action="clear-all">이 브라우저의 기록 모두 지우기</button>
      </details>`}
    </div>`;
  };

  const onClick = (event) => {
    if (!event.target.closest('[data-action="clear-all"]')) return;
    if (!window.confirm('이 브라우저에 저장된 모든 기록(증명 연습, AI와 탐구하기)을 지울까요? 지운 내용은 되돌릴 수 없습니다.')) return;
    clearAllAttempts();
    resetResearch();
    draw();
  };

  draw();
  const disposeTips = bindChartTips(root);
  root.addEventListener('click', onClick);
  return () => {
    disposeTips();
    root.removeEventListener('click', onClick);
  };
}
