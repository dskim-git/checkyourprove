// 해시 기반 화면 이동
//   #/                                   학생 홈 (활동 선택 타일)
//   #/practice                           증명법 선택
//   #/practice/:method                   활동 단계 선택
//   #/practice/:method/:level            명제 선택
//   #/practice/:method/:level/:problem   활동 화면
//   #/records                            내 기록
//   #/research                           AI와 탐구하기(연구 모드): 명제와 4단계 지도
//   #/research/:stage(/:index)           연구 단계 화면 (stage 1~4, index는 명제 순서)
//   #/research/consent                   연구 참여 동의
//   #/research/principle                 "AI는 어떻게 답할까?" 원리 활동
//   #/research/survey/(pre|post)         사전·사후 설문
//   #/teacher                            교사 화면 미리보기
//   #/teacher/progress                   연구 진행 현황(모든 회차)
//   #/teacher/grading(/:key)             증명 채점 목록 / 증명 하나 채점 (key = 학생 id~단계~명제 id)
//   #/teacher/rubric                     채점 루브릭 보기·고치기
//   #/teacher/chats(/:key)               AI 대화 태그 목록 / 대화 하나에 태그 붙이기 (key = 학생 id~명제 id)
//   #/teacher/chat-tags                  대화 태그 목록 보기·고치기
//   #/teacher/analysis(/:student)        연구 분석 개요 / 학생별 대시보드
//   #/teacher/surveys(/:id)              설문과 연구 동의서 / 설문 문항 고치기
//   #/teacher/principle                  원리 활동 진행(설명 띄우기, 학생에게 열 화면 정하기)
//   #/teacher/interviews(/:student)      면담 후보와 기록 목록 / 학생 한 명의 면담
//   #/teacher/recordings                 면담 녹음 관리(보관 기한, 듣기·내려받기·지우기)
//   #/account                            계정(시연 로그인, 처음 정보 입력, 승인 대기, 세션 코드)
//   #/settings(/:tab)                    내 설정: 계정, 화면·입력, 개인정보, 도움말 (학생·일반인, 교사·관리자의 개인 설정)
//   #/teacher/settings(/:tab)            교사 설정: 학급·세션, 탐구 진행, 증명 연습(학급별), 채점·분석 보기
//   #/admin(/:tab)                       관리자 설정: 사용자·가입, 연결표·요청, 연구 윤리, 연구 도구, AI, 연습 기본값, 공지·안내, 관리 기록
//   #/admin/paper(/analysis(/메뉴)|/:id)  수기 연구(관리자만): 종이 활동지 확인·채점 목록 / 연구 분석(메뉴: score, open 등) / 활동지 하나(id = P01-w1-1)
//   #/admin/paper/blind, /chats(/P01), /design   블라인드 채점 / AI 대화(MIZOU) / 설계 근거
//   #/admin/paper/students(/P01), /interviews(/P01), /recordings(/rec-…)   학생별 결과 / 면담 후보와 기록 / 녹음 관리(면담 글)
//                                        (예전 주소 #/teacher/admin(/links|/ethics)도 열림)
//   #/practice/guide                     증명법 한눈에 보기(직접·간접 증명법 설명)
//   #/demo-data                          시연 데이터: 이 브라우저의 기록을 파일로 내보내기·불러오기(시연 모드는 demo.html)
// 해시 방식은 배포 환경(Vercel)에서 별도 rewrite 설정 없이 동작한다.
// TODO: 라우팅 방식(해시 / History API)은 AGENTS.md의 결정 필요 항목이다.

import { renderHub } from './views/hubView.js';
import { renderMethodSelect } from './views/practice/methodSelectView.js';
import { renderLevelSelect } from './views/practice/levelSelectView.js';
import { renderProblemSelect } from './views/practice/problemSelectView.js';
import { renderActivity } from './views/practice/activityView.js';
import { renderRecords } from './views/recordsView.js';
import { renderResearchHome } from './views/research/researchHomeView.js';
import { renderResearchStage } from './views/research/stageView.js';
import { renderConsent } from './views/research/consentView.js';
import { renderSurvey } from './views/research/surveyView.js';
import { renderPrinciple } from './views/research/principleView.js';
import { renderAccount } from './views/accountView.js';
import { renderSettings } from './views/settingsView.js';
import { canTeach, currentUser, displayName, isAdmin } from './state/accountStore.js';
import { isBrowserOnly, isDemo, isFirebase } from './state/appMode.js';
import { renderLanding } from './views/landingView.js';
import { researchReady } from './state/researchStore.js';
import { icons } from './ui/icons.js';
import { activeNotices } from './state/adminStore.js';
import { dismissNotice, getPrefs } from './state/prefsStore.js';
import { renderMethodGuide } from './views/practice/methodGuideView.js';
import { renderDemoData } from './views/demoDataView.js';
import { notice, renderNotFound } from './ui/components.js';
import { isMethodOpen, openMethods } from './state/methodAvailability.js';
import { getMethod } from './data/methods.js';
import { levelStates } from './state/practiceProgress.js';
import { escapeHtml } from './ui/dom.js';

// 교사·관리자 화면(role이 있는 주소)은 따로 불러온다(2026-11-30 사용자 결정). 학생이 처음 받는 파일에서 빠진다.
// 수기 연구 화면은 관리자만 쓰므로 한 번 더 나눈다(2026-12-01 사용자 결정).
const staffBundle = { views: null, loading: null, load: () => import('./views/teacher/index.js') };
const paperBundle = { views: null, loading: null, load: () => import('./views/teacher/paper.js') };
/** 화면 묶음을 받는다. 실패하면 다음에 다시 받을 수 있게 비운다 */
function loadBundle(bundle) {
  bundle.loading ??= bundle.load().then((views) => {
    bundle.views = views;
    return views;
  }).catch((error) => {
    bundle.loading = null;
    throw error;
  });
  return bundle.loading;
}
export const loadStaffViews = () => loadBundle(staffBundle);
export const loadPaperViews = () => loadBundle(paperBundle);
// 주소의 render에 묶음을 적어 두면, 화면을 그리기 전에 그 묶음을 받는다
const inBundle = (bundle) => (name, toParams = (params) => params) => Object.assign((root, params) => bundle.views[name](root, toParams(params)), { bundle });
const staff = inBundle(staffBundle);
const paper = inBundle(paperBundle);

/**
 * 묶음을 받는 동안의 화면. 받으면 done()을 부르고, 다른 화면으로 갔으면 부르지 않는다.
 * 앱을 열어 둔 사이 새 버전이 배포되면 예전 파일이 없어 받지 못할 수 있다. 저절로 새로 고치지 않고 안내한다.
 */
function waitForBundle(bundle, root, done) {
  let active = true;
  const load = () => {
    root.innerHTML = '<div class="page" data-staff-loading><p class="meta" role="status">화면을 불러오는 중…</p></div>';
    loadBundle(bundle).then(() => { if (active) done(); }, (error) => {
      console.error(error);
      if (!active) return;
      root.innerHTML = `<div class="page" data-staff-error>
        <h1>화면을 불러오지 못했어요</h1>
        ${notice('warn', '인터넷 연결을 확인해 주세요', '연결이 괜찮다면 앱이 새 버전으로 바뀌었을 수 있어요. 새로 고침을 누르면 새 버전을 받습니다.')}
        <div class="actions actions--start">
          <button type="button" class="button button--primary" data-staff-reload>새로 고침</button>
          <button type="button" class="button button--secondary" data-staff-retry>다시 시도</button>
        </div>
      </div>`;
      root.querySelector('[data-staff-reload]').addEventListener('click', () => window.location.reload());
      root.querySelector('[data-staff-retry]').addEventListener('click', load);
    });
  };
  load();
  return () => { active = false; };
}

const ID = '([\\w-]+)';
// tab: 아래 탭 바에서 표시할 탭 · view: 'lesson'이면 활동에 집중하도록 탭 바를 숨긴다
const ROUTES = [
  { section: 'student', tab: 'home', title: null, pattern: /^\/$/, render: renderHub },
  { section: 'student', tab: 'practice', title: '증명 연습하기', pattern: /^\/practice$/, render: renderMethodSelect },
  { section: 'student', tab: 'practice', title: '증명법 한눈에 보기', pattern: /^\/practice\/guide$/, render: renderMethodGuide },
  { section: 'student', tab: 'practice', title: '증명 연습하기', pattern: new RegExp(`^/practice/${ID}$`), render: renderLevelSelect },
  { section: 'student', tab: 'practice', title: '증명 연습하기', pattern: new RegExp(`^/practice/${ID}/${ID}$`), render: renderProblemSelect },
  { section: 'student', tab: 'practice', view: 'lesson', title: '증명 연습하기', pattern: new RegExp(`^/practice/${ID}/${ID}/${ID}$`), render: renderActivity },
  { section: 'student', tab: 'records', title: '내 기록', pattern: /^\/records$/, render: renderRecords },
  { section: 'student', tab: 'research', title: 'AI와 탐구하기', pattern: /^\/research$/, render: renderResearchHome },
  { section: 'student', tab: 'research', view: 'lesson', title: 'AI와 탐구하기', pattern: /^\/research\/([1-4])(?:\/(\d+))?$/, render: renderResearchStage },
  { section: 'student', tab: 'research', title: '연구 참여 동의', pattern: /^\/research\/consent$/, render: renderConsent },
  { section: 'student', tab: 'research', view: 'lesson', title: 'AI는 어떻게 답할까?', pattern: /^\/research\/principle$/, render: renderPrinciple },
  { section: 'student', tab: 'research', view: 'lesson', title: '설문', pattern: /^\/research\/survey\/(pre|post)$/, render: renderSurvey },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '교사 업무판', pattern: /^\/teacher$/, render: staff('renderTeacher') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '연구 진행 현황', pattern: /^\/teacher\/progress$/, render: staff('renderResearchProgress') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '증명 채점', pattern: /^\/teacher\/grading$/, render: staff('renderGradingHome') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '증명 채점', pattern: /^\/teacher\/grading\/([\w~-]+)$/, render: staff('renderGrade') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '채점 루브릭', pattern: /^\/teacher\/rubric$/, render: staff('renderRubric') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: 'AI 대화 태그', pattern: /^\/teacher\/chats$/, render: staff('renderChatTagHome') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: 'AI 대화 태그', pattern: /^\/teacher\/chats\/([\w~-]+)$/, render: staff('renderChatTag') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '대화 태그 목록', pattern: /^\/teacher\/chat-tags$/, render: staff('renderChatTagList') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '연구 분석', pattern: /^\/teacher\/analysis$/, render: staff('renderAnalysisHome') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '연구 분석', pattern: /^\/teacher\/analysis\/([\w-]+)$/, render: staff('renderAnalysisStudent') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '설문 문항', pattern: /^\/teacher\/surveys$/, render: staff('renderSurveyList') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '원리 활동 진행', pattern: /^\/teacher\/principle$/, render: staff('renderPrinciplePace') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '설문 문항', pattern: /^\/teacher\/surveys\/([\w-]+)$/, render: staff('renderSurveyEdit') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '면담', pattern: /^\/teacher\/interviews$/, render: staff('renderInterviewHome') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '면담', pattern: /^\/teacher\/interviews\/([\w-]+)$/, render: staff('renderInterview') },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '녹음 관리', pattern: /^\/teacher\/recordings$/, render: staff('renderRecordings') },
  { section: 'account', tab: null, title: '계정', pattern: /^\/account$/, render: renderAccount },
  { section: 'account', tab: null, title: '시연 데이터', pattern: /^\/demo-data$/, render: renderDemoData },
  { section: 'account', tab: null, title: '내 설정', pattern: /^\/settings(?:\/(account|display|privacy|help))?$/, render: renderSettings },
  { section: 'teacher', role: 'teacher', tab: null, view: 'wide', title: '교사 설정', pattern: /^\/teacher\/settings(?:\/(sessions|research|practice|grading))?$/, render: staff('renderTeacherSettings') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '관리자 설정', pattern: /^\/admin(?:\/(users|links|ethics|tools|ai|practice|notices|data|audit))?$/, render: staff('renderAdmin') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '관리자 설정', pattern: /^\/teacher\/admin(?:\/(links|ethics))?$/, render: staff('renderAdmin', ([tab]) => [tab ?? 'users']) },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구', pattern: /^\/admin\/paper$/, render: paper('renderPaperHome') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 분석', pattern: /^\/admin\/paper\/analysis(?:\/([a-z]+))?$/, render: paper('renderPaperAnalysis') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 블라인드 채점', pattern: /^\/admin\/paper\/blind$/, render: paper('renderPaperBlind') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 AI 대화', pattern: /^\/admin\/paper\/chats$/, render: paper('renderPaperChats') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 AI 대화', pattern: /^\/admin\/paper\/chats\/(P\d{2})$/, render: paper('renderPaperChat') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 학생별 결과', pattern: /^\/admin\/paper\/students$/, render: paper('renderPaperStudents') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 학생별 결과', pattern: /^\/admin\/paper\/students\/(P\d{2})$/, render: paper('renderPaperStudent') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 면담', pattern: /^\/admin\/paper\/interviews$/, render: paper('renderPaperInterviews') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 면담', pattern: /^\/admin\/paper\/interviews\/(P\d{2})$/, render: paper('renderPaperInterview') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 녹음 관리', pattern: /^\/admin\/paper\/recordings$/, render: paper('renderPaperRecordings') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 면담 글', pattern: /^\/admin\/paper\/recordings\/(rec-[a-z0-9-]{1,40})$/, render: paper('renderPaperTranscript') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구 설계 근거', pattern: /^\/admin\/paper\/design$/, render: paper('renderPaperDesign') },
  { section: 'admin', role: 'admin', tab: null, view: 'wide', title: '수기 연구', pattern: /^\/admin\/paper\/(P\d{2}-w[1-3]-[1-3])$/, render: paper('renderPaperReview') },
];

const APP_TITLE = '증명 연습실';

// 첫 화면과 승인 확인(2026-11-27 사용자 요청): 서버 모드와 시연 모드에서는 로그인하지 않으면 어떤 주소든 첫 화면(앱 이름·소개·로그인),
// 로그인했지만 승인 전(정보 입력 전·승인 대기·거절)이면 계정 화면만. 프로토타입 모드(설정값 없음, 동작 테스트)는 지금처럼 미리보기.
const GATED = isFirebase || isDemo;
const LANDING = { section: 'landing', tab: null, view: 'landing', title: null, render: renderLanding };
const OPEN_WHEN_SIGNED_OUT = isDemo ? [/^\/demo-data$/] : [];
const OPEN_BEFORE_APPROVAL = [/^\/account$/, /^\/settings/, /^\/demo-data$/];

function gate(path, route) {
  if (!GATED) return route;
  const u = currentUser();
  if (!u) return OPEN_WHEN_SIGNED_OUT.some((re) => re.test(path)) ? route : LANDING;
  if (u.status !== 'approved' && !OPEN_BEFORE_APPROVAL.some((re) => re.test(path))) return ROUTES.find((r) => r.section === 'account' && r.pattern.test('/account'));
  return route;
}

function currentPath() {
  const hash = window.location.hash.replace(/^#/, '');
  return hash.startsWith('/') ? hash : '/';
}

/** 역할에 맞지 않는 화면이면 막는 글 (서버 연결 뒤에는 보안 규칙이 실제로 막는다) */
/** 관리자가 열지 않은 증명법(수학적 귀납법, 2026-11-30)의 연습 주소는 막는다 */
function closedMethodBlock(path) {
  const id = path.match(/^\/practice\/([^/]+)/)?.[1];
  if (!id || !getMethod(id) || isMethodOpen(id)) return null;
  return `<div class="page" data-method-closed>
    <h1>지금은 열려 있지 않은 증명법이에요</h1>
    <div class="notice notice--lock" role="note"><div class="notice__body"><p class="notice__title">${escapeHtml(getMethod(id).label)} 연습은 지금 쓸 수 없어요.</p>
      <p>선생님이 열어 주시면 여기에서 연습할 수 있어요.</p></div></div>
    <p><a class="button button--secondary" href="#/practice">증명법 고르기로</a></p>
  </div>`;
}

function roleBlock(route) {
  if (!route.role) return null;
  const u = currentUser();
  const ok = route.role === 'admin' ? isAdmin(u) : canTeach(u);
  if (ok) return null;
  const who = route.role === 'admin' ? '관리자' : '교사';
  return `<div class="page">
    <h1>${who}만 볼 수 있어요</h1>
    <div class="notice notice--lock" role="note"><div class="notice__body"><p class="notice__title">${u ? `${escapeHtml(displayName(u))} 계정은 ${who} 화면을 볼 수 없어요.` : '로그인하지 않았어요.'}</p>
      <p>${u ? '역할이 잘못되었다면 관리자에게 말해 주세요.' : `${who} 계정으로 로그인하세요.${isBrowserOnly ? ' 서버 연결 전에는 로그인 화면의 "시연용 역할로 보기"를 쓸 수 있어요.' : ''}`}</p></div></div>
    <p><a class="button button--secondary" href="${u ? '#/' : '#/account'}">${u ? '홈으로' : '로그인'}</a></p>
  </div>`;
}

/** 머리글 오른쪽: 로그인 전 [로그인] / 학생·일반인 [⚙] / 교사 [교사 업무판][⚙] / 관리자 [교사][관리자][⚙] */
function drawAppNav(user) {
  const nav = document.querySelector('[data-app-nav]');
  if (!nav) return;
  const link = (href, sec, text, extra = '') => `<a class="app-bar__link" href="${href}" data-nav="${sec}"${extra}>${text}</a>`;
  if (!user) {
    nav.innerHTML = link('#/account', 'account', '로그인', ' data-account-chip');
    return;
  }
  const admin = isAdmin(user);
  const teach = canTeach(user);
  nav.innerHTML = [
    teach ? link('#/teacher', 'teacher', admin ? '<span class="app-bar__short">교사</span><span class="app-bar__long">교사 업무판</span>' : '교사 업무판', ' aria-label="교사 업무판"') : '',
    admin ? link('#/admin', 'admin', '<span class="app-bar__short">관리자</span><span class="app-bar__long">관리자 보드</span>', ' aria-label="관리자 보드"') : '',
    link('#/settings', 'account', icons.gear, ` data-account-chip aria-label="내 설정 (${escapeHtml(displayName(user))})" title="내 설정"`),
  ].join('');
}

/** 앱 위쪽 공지 (관리자가 올린 공지 중 내 역할에 맞고 기한이 지나지 않은 것, 닫으면 이 기기에서 숨김) */
// 서버에 저장하지 못했다는 알림(firebase 모드). 닫을 때까지 공지 띠에 둔다.
let remoteErrors = [];

function drawNoticeBar(user) {
  const bar = document.querySelector('[data-notice-bar]');
  if (!bar) return;
  const hidden = getPrefs().dismissedNotices;
  const list = activeNotices(user?.role ?? null).filter((n) => !hidden.includes(n.id));
  bar.innerHTML = remoteErrors.map((e) => `<div class="notice-bar__item" role="alert" data-remote-error="${e.id}">
    <p><strong>서버에 저장하지 못했어요</strong> <span>${escapeHtml(e.message)}</span></p>
    <button type="button" class="button button--ghost button--small" data-dismiss-error aria-label="알림 닫기">닫기</button>
  </div>`).join('') + list.map((n) => `<div class="notice-bar__item" role="status" data-notice-id="${escapeHtml(n.id)}">
    <p><strong>${escapeHtml(n.title)}</strong>${n.body ? ` <span>${escapeHtml(n.body)}</span>` : ''}</p>
    <button type="button" class="button button--ghost button--small" data-dismiss-notice aria-label="공지 닫기: ${escapeHtml(n.title)}">닫기</button>
  </div>`).join('');
  bar.hidden = !list.length && !remoteErrors.length;
}

window.addEventListener('checkyourprove:remote-error', (event) => {
  remoteErrors = [...remoteErrors, { id: Date.now().toString(36), message: event.detail?.message ?? '' }].slice(-3);
  drawNoticeBar(currentUser());
});

document.addEventListener('click', (event) => {
  const e = event.target.closest?.('[data-dismiss-error]');
  if (e) {
    remoteErrors = remoteErrors.filter((x) => x.id !== e.closest('[data-remote-error]').dataset.remoteError);
    drawNoticeBar(currentUser());
    return;
  }
  const b = event.target.closest?.('[data-dismiss-notice]');
  if (!b) return;
  dismissNotice(b.closest('[data-notice-id]').dataset.noticeId);
  drawNoticeBar(currentUser());
});

// 서버의 계정 값이 바뀌면 다시 그릴 화면(계정·설정·관리자·교사 업무판과 교사 설정). 채점처럼 고르는 중인 값이 있는 화면은 다시 그리지 않는다.
const LIVE = [/^\/account$/, /^\/settings/, /^\/admin(?!\/paper)/, /^\/teacher\/admin/, /^\/teacher$/, /^\/teacher\/settings/];
const userSig = (u) => (u ? `${u.uid}|${u.role}|${u.status}` : '');
// 서버의 학급·세션·기록 값이 바뀌면 다시 그릴 목록 화면(4-2). 글을 쓰거나 고르는 화면(단계·채점 하나·면담 하나)은 다시 그리지 않는다.
const LIVE_DATA = [/^\/$/, /^\/records$/, /^\/research$/, /^\/account$/, /^\/settings/, /^\/admin(?!\/paper)/, /^\/teacher$/, /^\/teacher\/settings/,
  /^\/teacher\/grading$/, /^\/teacher\/chats$/, /^\/teacher\/analysis$/, /^\/teacher\/interviews$/];
// 내 탐구 기록이 서버에서 오기 전에는 탐구 화면을 그리지 않는다(빈 기록으로 서버 기록을 덮지 않게)
const LOADING = { section: 'student', tab: 'research', title: 'AI와 탐구하기', render: (root) => {
  root.innerHTML = '<div class="page"><p class="meta" role="status">탐구 기록을 불러오는 중…</p></div>';
} };

// 열린 증명법이나 단계 잠금·인증이 바뀌면 다시 그릴 고르는 화면(증명법·활동 단계·명제 선택, 한눈에 보기). 활동 화면은 쓰던 글을 지키려고 다시 그리지 않는다.
const PRACTICE_PICK = /^\/practice(?:\/[^/]+){0,2}$/;
const practiceSig = () => openMethods().map((m) => `${m.id}:${levelStates(m.id).map((s) => s.state).join()}`).join('|');

let waitingForData = false;

export function startRouter(root) {
  let cleanup = null;
  let firstRender = true;
  let shownSig = userSig(currentUser());
  let shownPractice = practiceSig();

  // refresh: 서버 값이 바뀌어 같은 화면을 다시 그릴 때(맨 위로 올리지 않고, 초점을 있던 칸에 돌려준다)
  const render = ({ refresh = false } = {}) => {
    const focusId = refresh ? document.activeElement?.id : null;
    cleanup?.();
    cleanup = null;

    const path = currentPath();
    shownSig = userSig(currentUser());
    shownPractice = practiceSig();
    let params = [];
    const found = ROUTES.find((candidate) => {
      const match = path.match(candidate.pattern);
      if (match) params = match.slice(1);
      return Boolean(match);
    });
    let route = gate(path, found);
    if (route === found && isFirebase && /^\/research/.test(path) && !researchReady()) route = LOADING;
    waitingForData = route === LOADING;
    if (route !== found) params = [];

    root.innerHTML = '';
    try {
      const blocked = route ? roleBlock(route) ?? (route === found ? closedMethodBlock(path) : null) : null;
      if (blocked) {
        root.innerHTML = blocked;
      } else if (route?.render.bundle && !route.render.bundle.views) {
        const first = firstRender; // 처음 연 화면이면 받은 뒤에도 초점을 옮기지 않는다
        cleanup = waitForBundle(route.render.bundle, root, () => render({ refresh: first }));
      } else if (route) {
        cleanup = route.render(root, params) ?? null;
      } else {
        renderNotFound(root);
      }
    } catch (error) {
      // 화면을 그리다 오류가 나면 빈 화면 대신 오류 내용을 보여 준다(저장된 기록이 예상과 다를 때 원인을 찾기 위해)
      console.error(error);
      cleanup = null;
      const where = String(error?.stack ?? '').split('\n').find((line) => line.includes('/src/')) ?? '';
      root.innerHTML = `<div class="page">
        <h1>화면을 열지 못했어요</h1>
        <div class="notice notice--warn" role="alert"><div class="notice__body">
          <p class="notice__title">${escapeHtml(error?.message ?? String(error))}</p>
          ${where ? `<p class="meta">${escapeHtml(where.trim())}</p>` : ''}
        </div></div>
        <p>이 내용을 알려 주시면 원인을 찾을 수 있어요. 새로 고침(Ctrl + Shift + R)을 한 뒤에도 같으면 저장된 기록 때문일 수 있어요.</p>
        <p><a class="button button--secondary" href="#/">홈으로</a></p>
      </div>`;
    }

    document.title = route?.title ? `${route.title} - ${APP_TITLE}` : APP_TITLE;
    // 머리글의 계정 링크: 로그인했으면 이름, 아니면 "로그인"
    const u = currentUser();
    drawAppNav(u);
    drawNoticeBar(u);
    document.body.dataset.view = route?.view ?? 'app';
    document.querySelectorAll('[data-nav]').forEach((link) => {
      if (link.dataset.nav === route?.section) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-tab]').forEach((link) => {
      if (link.dataset.tab === route?.tab) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });

    // 화면이 바뀌면 맨 위로 올리고, 화면 읽기 프로그램 사용자를 위해 제목으로 초점을 옮긴다.
    if (refresh) {
      if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
    } else if (!firstRender) {
      window.scrollTo(0, 0);
      const heading = root.querySelector('h1');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    }
    firstRender = false;
    // 교사·관리자는 다른 화면에 있을 때 미리 받아 둔다(업무판을 바로 열고, 새 버전 배포로 못 받는 일을 줄인다)
    if (canTeach(u)) loadStaffViews().catch(() => {});
    if (isAdmin(u)) loadPaperViews().catch(() => {});
  };

  window.addEventListener('hashchange', () => render());
  // 서버 값(계정·역할·명단 등)이 바뀌면 지금 화면을 다시 그린다. 글을 쓰는 중이면 쓴 글을 지키려고 미룬다.
  let timer = null;
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const a = document.activeElement;
      // 글이 들어 있는 칸에 쓰는 중이면 미룬다(빈 칸은 잃을 것이 없으니 다시 그리고 초점을 돌려준다)
      const typing = a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'file'].includes(a.type))) && a.value !== '';
      if (typing || document.querySelector('dialog[open]')) {
        a?.addEventListener('blur', refresh, { once: true });
        return;
      }
      // 내 역할·승인 상태가 바뀌었거나 계정을 보여 주는 화면이면 다시 그리고, 아니면 머리글만
      if (userSig(currentUser()) !== shownSig || LIVE.some((re) => re.test(currentPath())) || LIVE_DATA.some((re) => re.test(currentPath()))) render({ refresh: true });
      else {
        drawAppNav(currentUser());
        drawNoticeBar(currentUser());
      }
    }, 60);
  };
  window.addEventListener('checkyourprove:accounts', refresh);
  // 학급·세션·기록(4-2): 불러오기를 기다리던 화면이거나 목록 화면이면 다시 그린다
  window.addEventListener('checkyourprove:data', () => {
    if (waitingForData) {
      if (researchReady()) render();
      return;
    }
    // 서버 모드: 주소로 바로 연(또는 새로 고친) 상세 화면(채점 하나, 대화 하나, 학생별 분석, 면담 등)은
    // 데이터가 오기 전에 "찾을 수 없음"으로 그려질 수 있다. 그 상태면 데이터가 올 때 다시 그린다.
    if (isFirebase && root.querySelector('[data-not-found]')) {
      render();
      return;
    }
    // 증명법이 열리거나 닫혔을 때, 통과 기록·설정이 늦게 와서 단계 잠금이 바뀌었을 때(느린 연결에서 새로 고친 경우 등):
    // 막힌 화면이나 고르는 화면이면 다시 그린다
    if (practiceSig() !== shownPractice && (root.querySelector('[data-method-closed], [data-level-locked]') || PRACTICE_PICK.test(currentPath()))) {
      render({ refresh: true });
      return;
    }
    if (LIVE_DATA.some((re) => re.test(currentPath()))) refresh();
  });
  render();
}
