// 관리자 > 수기 연구 > 연구 분석 (#/admin/paper/analysis/메뉴)
// 주제별 메뉴(2026-12-02 사용자 요청): 한눈에 보기, 사전·사후 설문, 설문 구조(CFA, 2026-12-07), 증명 점수, 반영 비율과 자기 진단, 확신·증명법·체크, 서술 답, 채점 품질.
// 사전·사후 설문 탭과 한눈에 보기의 설문 칸은 paperSurveyView.js(대시보드 부품은 ui/dashboard.js). 다른 탭을 고치면 한눈에 보기의 그 칸도 함께 고친다(2026-12-04 사용자 요청).
// 증명 점수 탭과 한눈에 보기의 점수 칸은 paperScoreView.js. 설문은 미리 계산한 통계(학생별 응답을 묶은 것), 점수는 선생님이 채점을 끝낸 것만 쓴다.
// 서술 답은 AI가 비슷한 뜻끼리 묶고 관리자가 고친다(services/paperOpen.js). 낱말 빈도는 워드클라우드로 본다.
// 고른 메뉴 밖의 조건(반, 점수 출처, 확인한 답만, 명제, 질문)은 메뉴를 옮겨도 이 탭에 남는다.

import { PAPER_OPEN, PAPER_SOURCES } from '../../data/paperStudy.js';
import { toCsv } from '../../services/paperAnalysis.js';
import { addGroup, groupOf, groupOpenAnswers, moveAnswer, openQuestion, openSummary, removeGroup, renameGroup } from '../../services/paperOpen.js';
import { flushPaper, isConfirmed, paperItems, paperStats, paperSurveys } from '../../state/paperStore.js';
import { bindChartTips } from '../../ui/charts.js';
import { handleJump } from '../../ui/dashboard.js';
import { escapeHtml } from '../../ui/dom.js';
import { loadPaperNotes, paperNotesReady } from './paperNotes.js';
import { downloadCsv, paperChrome, withPaper } from './paperParts.js';
import { scoreCsv, scoreOverviewCard, scoreSection, scoreStudentsCsv } from './paperScoreView.js';
import { answerCsv, answerOverviewCard, answerSection, answerUnitsCsv } from './paperAnswerView.js';
import { cfaCsv, cfaOverviewCard, cfaSection } from './paperCfaView.js';
import { chatCsv, chatOverviewCard, chatSection, chatStudentsCsv } from './paperChatDashView.js';
import { openOverviewCard, openSection } from './paperOpenView.js';
import { qualityCsv, qualityOverviewCard, qualityRecheckCsv, qualitySection } from './paperQualityView.js';
import { reflectCsv, reflectOverviewCard, reflectSection, reflectStudentsCsv } from './paperReflectView.js';
import { surveyCsv, surveyOverviewCard, surveySection } from './paperSurveyView.js';


/** 메뉴: lead는 메뉴 맨 위에 쓰는 "여기서 보는 것" */
const MENU = [
  { id: 'overview', label: '한눈에 보기', lead: '주제마다 핵심 수치만 모았습니다. 자세한 그래프와 표는 각 메뉴에서 봅니다.' },
  { id: 'survey', label: '사전·사후 설문', lead: 'AI 리터러시 설문(20문항, 5점 척도)이 사전에서 사후로 어떻게 달라졌는지 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'cfa', label: '설문 구조(CFA)', lead: '사전·사후 설문을 네 영역(5문항씩)으로 나눈 구조가 학생들의 응답에 맞는지 확인적 요인분석(CFA)으로 점검합니다. 학생이 적어 확정이 아니라 영역별 결과를 얼마나 조심해서 읽을지 알려 주는 참고입니다.' },
  { id: 'score', label: '증명 점수', lead: '1차시 나의 증명, 2차시 AI의 증명, 3차시 최종 증명의 점수가 어떻게 달라졌는지 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'reflect', label: '반영 비율과 자기 진단', lead: '학생이 3차시에 표시한 나의 답변 비율과 보완할 점 체크가 점수, 실제 글, AI 대화 태그와 어떻게 이어지는지 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'answers', label: '확신·증명법·체크', lead: '학생이 활동지에 표시한 확신(별), 체크한 증명 방법, 보완할 점 체크가 차시마다 어떻게 달라졌고 점수·실제 증명법과 어떻게 이어지는지 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'chat', label: 'AI 대화 분석', lead: '2차시에 학생이 MIZOU와 나눈 대화를 얼마나, 어떻게 썼는지 선생님이 붙인 태그와 옮겨 적은 방법, 메모로 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'open', label: '서술 답', lead: '학생이 글로 쓴 답을 비슷한 뜻끼리 묶어 보고, 답의 길이와 점수·반영 비율, 반별 차이를 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'quality', label: '채점 품질', lead: '채점자끼리 점수가 얼마나 같은지, 증명 판독이 맞았는지, AI 채점 제안이 확정 점수와 얼마나 같은지 봅니다.' },
];
export const analysisHref = (tab) => `#/admin/paper/analysis${tab && tab !== 'overview' ? `/${tab}` : ''}`;

const menuNav = (tab) => `<nav class="an-menu" aria-label="연구 분석 메뉴"><ul>${MENU.map((m) => `<li><a href="${analysisHref(m.id)}"${m.id === tab ? ' class="is-on" aria-current="page"' : ''}>${escapeHtml(m.label)}</a></li>`).join('')}</ul></nav>`;

// ── 한눈에 보기 ──
function overview(all, items, view, usable) {
  return `<div class="an-overview">
    ${surveyOverviewCard(paperStats('survey'), paperSurveys(), analysisHref('survey'))}
    ${cfaOverviewCard(paperStats('survey'), paperSurveys(), analysisHref('cfa'))}
    ${scoreOverviewCard(items, view.source, analysisHref('score'))}
    ${reflectOverviewCard(all, view, usable, analysisHref('reflect'))}
    ${answerOverviewCard(all, view, usable, analysisHref('answers'))}
    ${chatOverviewCard(all, view, analysisHref('chat'))}
    ${openOverviewCard(all, view, usable, analysisHref('open'))}
    ${qualityOverviewCard(all, view, analysisHref('quality'))}
  </div>`;
}

const filterBar = (view, items) => {
  const confirmed = items.filter((i) => isConfirmed(i.id)).length;
  return `<section class="an-filter" aria-label="활동지 분석 조건">
    <div class="paper-filter"><div class="field"><label class="field__label" for="pa-class">반</label>
      <select class="field__select" id="pa-class" name="klass">${[['all', '전체'], ['9', '9반'], ['10', '10반']].map(([v, t]) => `<option value="${v}"${v === view.klass ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="field"><label class="field__label" for="pa-source">점수 출처</label>
      <select class="field__select" id="pa-source" name="source">${PAPER_SOURCES.map((x) => `<option value="${x.id}"${x.id === view.source ? ' selected' : ''}>${escapeHtml(x.label)}</option>`).join('')}</select></div>
      <label class="check"><input type="checkbox" name="confirmed"${view.confirmed ? ' checked' : ''}><span>확인한 답만 쓰기 <span class="meta">답 ${items.length}개 중 ${confirmed}개를 확인했습니다. 점수에는 적용되지 않습니다(채점을 끝낸 것만 씀).</span></span></label></div>
  </section>`;
};

// 메뉴를 옮겨도 고른 조건을 지킨다(이 탭에서만)
const view = { klass: 'all', confirmed: false, source: 'r1', surveySet: 'all', cfaSet: 'all', openQ: PAPER_OPEN[0].id, openEdit: false, prop: 'all', pair: 'r1-r2' };
const run = { step: null, error: '' };

/** 다시 그릴 때 펼쳐 둔 칸을 알아보는 이름(그래프마다 있는 "표로 보기"를 서로 구별한다) */
const foldKey = (d) => `${d.closest('figure, section')?.querySelector('.chart__title, h2')?.textContent ?? ''}|${d.querySelector('summary')?.textContent}`;

export function renderPaperAnalysis(root, [tabId] = []) {
  const tab = MENU.some((m) => m.id === tabId) ? tabId : 'overview';
  return withPaper(root, '수기 연구', () => {
    let alive = true;
    const draw = (focusName = null) => {
      const all = paperItems();
      const items = all.filter((i) => view.klass === 'all' || String(Number(i.class)) === view.klass);
      const usable = (id) => !view.confirmed || isConfirmed(id);
      // 증명 점수, 반영 비율과 자기 진단: 명제 하나만 볼 수 있다(2026-12-02 사용자 요청)
      const open = [...root.querySelectorAll('details[open]')].map(foldKey);
      const menu = MENU.find((m) => m.id === tab);
      const body = {
        overview: () => overview(all, items, view, usable),
        survey: () => surveySection(paperStats('survey'), paperSurveys(), view.surveySet),
        cfa: () => cfaSection(paperStats('survey'), paperSurveys(), view.cfaSet),
        score: () => scoreSection(all, view, usable),
        reflect: () => reflectSection(all, view, usable),
        answers: () => answerSection(all, view, usable),
        open: () => openSection(all, view, run, usable),
        chat: () => chatSection(all, view),
        quality: () => qualitySection(all, view),
      }[tab]();
      root.innerHTML = `<div class="page page--teacher page--analysis page--paper page--dash">
        ${paperChrome('analysis', '종이 활동지와 사전·사후 설문의 결과를 주제별로 봅니다. 관리자만 볼 수 있습니다.')}
        ${menuNav(tab)}
        <p class="an-lead">${escapeHtml(menu.lead)}</p>
        ${['survey', 'cfa', 'score', 'reflect', 'answers', 'chat', 'open', 'quality'].includes(tab) ? '' : filterBar(view, items)}
        ${body}
      </div>`;
      root.querySelectorAll('details').forEach((d) => { if (open.includes(foldKey(d))) d.open = true; });
      if (focusName) root.querySelector(`[name="${focusName}"], [data-action="${focusName}"]`)?.focus({ preventScroll: true });
    };
    // 다시 그려도 스크롤 위치와 초점을 지킨다(묶음 이름 칸을 벗어나 다음 칸으로 간 경우 등)
    const keep = (focusName) => {
      const y = window.scrollY;
      const focused = document.activeElement?.id;
      draw(focusName);
      if (!focusName && focused) root.querySelector(`#${CSS.escape(focused)}`)?.focus({ preventScroll: true });
      window.scrollTo(0, y);
    };
    const coding = () => openSummary(paperItems(), view.openQ).coding;
    const runAi = async (fresh) => {
      if (run.step != null) return;
      if (fresh && coding()?.groups?.length && !window.confirm('묶음을 처음부터 다시 정할까요? 지금의 묶음 이름과, 직접 옮긴 답의 묶음이 모두 새로 바뀝니다.')) return;
      run.error = '';
      run.step = '시작하는 중…';
      keep();
      try {
        const r = await groupOpenAnswers(paperItems(), view.openQ, {
          fresh,
          onStep: (t) => {
            run.step = t;
            const slot = root.querySelector('[data-open-step]');
            if (slot && alive) slot.textContent = t;
          },
        });
        if (!r.assigned && !r.groups.length) run.error = '묶을 답이 없습니다.';
      } catch (error) {
        run.error = error?.message || 'AI가 답하지 못했어요. 잠시 뒤 다시 눌러 주세요.';
      }
      run.step = null;
      if (alive) keep();
    };
    const onChange = ({ target: t }) => {
      if (t.dataset.move) {
        const a = openSummary(paperItems(), view.openQ).answers.find((x) => x.id === t.dataset.move);
        if (a) moveAnswer(view.openQ, a, t.value || null);
        keep();
        return;
      }
      if (t.dataset.groupLabel || t.dataset.groupDesc) {
        const label = t.dataset.groupLabel ? t.value.trim() : null;
        if (t.dataset.groupLabel && !label) { keep(t.name); return; }
        renameGroup(view.openQ, t.dataset.groupLabel ?? t.dataset.groupDesc, label != null ? { label: label.slice(0, 40) } : { desc: t.value.trim().slice(0, 160) });
        keep();
        return;
      }
      if (!(t.name in view)) return;
      view[t.name] = t.type === 'checkbox' ? t.checked : (t.name === 'prop' && t.value !== 'all') ? Number(t.value) : t.value;
      if (t.name === 'openQ') run.error = '';
      keep(t.type === 'radio' ? null : t.name); // 라디오는 이름이 같으므로 id로 초점을 되찾는다
    };
    const onClick = (event) => {
      if (handleJump(root, event)) return;
      const b = event.target.closest('[data-action]');
      if (!b) return;
      const action = b.dataset.action;
      if (action === 'open-new') runAi(true);
      else if (action === 'open-again') runAi(true);
      else if (action === 'open-rest') runAi(false);
      else if (action === 'open-edit') {
        view.openEdit = !view.openEdit;
        flushPaper();
        keep(action);
      } else if (action === 'group-remove') {
        removeGroup(view.openQ, b.dataset.group);
        keep();
      } else if (action === 'survey-csv') {
        downloadCsv(surveyCsv(paperStats('survey'), paperSurveys()), '수기연구-설문-결과표.csv');
      } else if (action === 'cfa-csv') {
        downloadCsv(cfaCsv(paperStats('survey'), paperSurveys()), '수기연구-설문구조CFA-결과표.csv');
      } else if (action === 'score-csv' || action === 'score-students-csv') {
        const own = paperItems().filter((i) => (view.klass === 'all' || String(Number(i.class)) === view.klass) && (view.prop === 'all' || i.prop === view.prop));
        const students = action === 'score-students-csv';
        downloadCsv((students ? scoreStudentsCsv : scoreCsv)(own, view.source), `수기연구-증명점수-${students ? '학생별' : '결과표'}.csv`);
      } else if (action === 'reflect-csv' || action === 'reflect-students-csv') {
        const students = action === 'reflect-students-csv';
        downloadCsv((students ? reflectStudentsCsv : reflectCsv)(paperItems(), view, (id) => !view.confirmed || isConfirmed(id)), `수기연구-반영비율-${students ? '학생별' : '결과표'}.csv`);
      } else if (action === 'answers-csv' || action === 'answers-units-csv') {
        const units = action === 'answers-units-csv';
        downloadCsv((units ? answerUnitsCsv : answerCsv)(paperItems(), view, (id) => !view.confirmed || isConfirmed(id)), `수기연구-확신증명법체크-${units ? '증명별' : '결과표'}.csv`);
      } else if (action === 'chat-csv' || action === 'chat-students-csv') {
        downloadCsv((action === 'chat-students-csv' ? chatStudentsCsv : chatCsv)(paperItems(), view), `수기연구-AI대화-${action === 'chat-students-csv' ? '대화별' : '결과표'}.csv`);
      } else if (action === 'quality-csv' || action === 'quality-recheck-csv') {
        const recheck = action === 'quality-recheck-csv';
        downloadCsv((recheck ? qualityRecheckCsv : qualityCsv)(paperItems(), view), `수기연구-채점품질-${recheck ? '다시볼증명' : '결과표'}.csv`);
      } else if (action === 'open-csv') {
        const q = openQuestion(view.openQ);
        const s = openSummary(paperItems(), q.id);
        const name = (a) => s.groups.find((g) => g.id === groupOf(s.coding, a));
        downloadCsv(toCsv([['연구 번호', '반', '명제', '답', '묶음', '묶음 설명'], ...s.answers.map((a) => [a.code, a.class, a.prop, a.text, name(a)?.label ?? '(묶지 않음)', name(a)?.desc ?? ''])]), `수기연구-서술답-${q.id}.csv`);
      }
    };
    const onSubmit = (event) => {
      if (!event.target.matches('[data-group-add]')) return;
      event.preventDefault();
      const label = event.target.elements.gnew.value.trim();
      if (!label) return;
      addGroup(view.openQ, label);
      keep('gnew');
    };
    draw();
    // 분석 풀이 글은 따로 불러온 뒤 다시 그린다(못 불러와도 분석은 그대로 보인다)
    if (!paperNotesReady()) loadPaperNotes().then(() => { if (alive) keep(); }, () => {});
    const stopTips = bindChartTips(root);
    root.addEventListener('change', onChange);
    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
    return () => {
      alive = false;
      flushPaper();
      stopTips();
      root.removeEventListener('change', onChange);
      root.removeEventListener('click', onClick);
      root.removeEventListener('submit', onSubmit);
    };
  });
}
