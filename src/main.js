import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles/app.css';

import { startRouter } from './router.js';
import { applyPrefs } from './state/prefsStore.js';
import { isBrowserOnly, isDemo, isFirebase } from './state/appMode.js';
import { APP_INFO } from './data/appInfo.js';

// 내 설정의 화면 설정(화면 색, 글자 크기, 대비, 움직임)을 먼저 건다
applyPrefs();

// 화면 맨 아래: 버전(문제를 알릴 때 어느 버전인지 알 수 있게, 2026-12-08). 설정값이 없는 개발용 화면에는 "프로토타입" 표시와 안내를 단다
{
  const foot = document.querySelector('.app-foot');
  const version = document.createElement('p');
  version.className = 'app-foot__version';
  version.textContent = `${APP_INFO.name} ${APP_INFO.version}`;
  foot?.append(version);
  if (isBrowserOnly && !isDemo) {
    const tag = Object.assign(document.createElement('span'), { className: 'tag tag--proto', textContent: '프로토타입' });
    document.querySelector('.app-bar .brand')?.after(tag);
    const note = foot?.querySelector('p');
    if (note) note.textContent = '프로토타입입니다. 로그인, 서버 저장, 실제 AI 연결은 없습니다. 작성한 내용은 이 브라우저에만 임시로 보관됩니다.';
  }
}

const main = document.querySelector('#main');

// 해시 라우팅과 충돌하지 않도록 "본문으로 건너뛰기"는 초점 이동으로 처리한다.
document.querySelector('.skip-link')?.addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});

// firebase 모드(설정값이 있을 때): 로그인 상태와 내 계정 문서를 먼저 받고 화면을 그린다.
// Firebase SDK는 이때만 따로 불러온다(프로토타입·시연 모드에서는 받지 않음).
async function start() {
  if (isFirebase) {
    main.innerHTML = '<div class="page"><p class="meta" role="status">계정 정보를 불러오는 중…</p></div>';
    const foot = document.querySelector('.app-foot p');
    if (foot) foot.textContent = '계정과 학습·탐구 기록은 서버에 저장합니다. AI와 탐구하기와 증명 연습의 점검은 서버를 거쳐 AI가 답합니다. AI도 틀릴 수 있어요.';
    try {
      const { initAccountSync } = await import('./firebase/accountSync.js');
      await initAccountSync();
    } catch (error) {
      console.error(error);
      window.dispatchEvent(new window.CustomEvent('checkyourprove:remote-error', { detail: { message: `서버에 연결하지 못했어요: ${error.message}` } }));
    }
  }
  startRouter(main);
}

start();
