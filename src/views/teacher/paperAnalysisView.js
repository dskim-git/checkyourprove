// 관리자 > 수기 연구 > 연구 분석 (#/admin/paper/analysis/메뉴)
// 주제별 메뉴(2026-12-02 사용자 요청): 한눈에 보기, 사전·사후 설문, 증명 점수, 반영 비율과 자기 진단, 확신·증명법·체크, 서술 답, 채점 품질.
// 사전·사후 설문 탭과 한눈에 보기의 설문 칸은 paperSurveyView.js(대시보드 부품은 ui/dashboard.js). 다른 탭을 고치면 한눈에 보기의 그 칸도 함께 고친다(2026-12-04 사용자 요청).
// 증명 점수 탭과 한눈에 보기의 점수 칸은 paperScoreView.js. 설문은 미리 계산한 통계(학생별 응답을 묶은 것), 점수는 선생님이 채점을 끝낸 것만 쓴다.
// 서술 답은 AI가 비슷한 뜻끼리 묶고 관리자가 고친다(services/paperOpen.js). 낱말 빈도는 워드클라우드로 본다.
// 고른 메뉴 밖의 조건(반, 점수 출처, 확인한 답만, 명제, 질문)은 메뉴를 옮겨도 이 탭에 남는다.

import { PAPER_OPEN, PAPER_SOURCES } from '../../data/paperStudy.js';
import { aiAgreement, raterPairs, readingSummary, toCsv } from '../../services/paperAnalysis.js';
import { addGroup, groupOf, groupOpenAnswers, moveAnswer, openQuestion, openSummary, removeGroup, renameGroup } from '../../services/paperOpen.js';
import { flushPaper, isConfirmed, isGraded, paperItems, paperStats, paperSurveys } from '../../state/paperStore.js';
import { barList, bindChartTips, statTiles } from '../../ui/charts.js';
import { handleJump } from '../../ui/dashboard.js';
import { escapeHtml } from '../../ui/dom.js';
import { downloadCsv, paperChrome, withPaper } from './paperParts.js';
import { scoreCsv, scoreOverviewCard, scoreSection, scoreStudentsCsv } from './paperScoreView.js';
import { answerCsv, answerOverviewCard, answerSection, answerUnitsCsv } from './paperAnswerView.js';
import { chatCsv, chatOverviewCard, chatSection, chatStudentsCsv } from './paperChatDashView.js';
import { openOverviewCard, openSection } from './paperOpenView.js';
import { reflectCsv, reflectOverviewCard, reflectSection, reflectStudentsCsv } from './paperReflectView.js';
import { surveyCsv, surveyOverviewCard, surveySection } from './paperSurveyView.js';

const fmt = (v, d = 1) => (v == null ? '–' : Number(v).toFixed(d));
const signed = (v, d = 1) => (v == null ? '–' : `${v > 0 ? '+' : ''}${Number(v).toFixed(d)}`);
const table = (head, rows, label) => `<div class="table-wrap" role="region" aria-label="${escapeHtml(label)}" tabindex="0"><table class="data-table data-table--compact">
  <thead><tr>${head.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(([first, ...rest]) => `<tr><th scope="row">${escapeHtml(first)}</th>${rest.map((c) => `<td class="num">${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

/** 메뉴: lead는 메뉴 맨 위에 쓰는 "여기서 보는 것" */
const MENU = [
  { id: 'overview', label: '한눈에 보기', lead: '주제마다 핵심 수치만 모았습니다. 자세한 그래프와 표는 각 메뉴에서 봅니다.' },
  { id: 'survey', label: '사전·사후 설문', lead: 'AI 리터러시 설문(20문항, 5점 척도)이 사전에서 사후로 어떻게 달라졌는지 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'score', label: '증명 점수', lead: '1차시 나의 증명, 2차시 AI의 증명, 3차시 최종 증명의 점수가 어떻게 달라졌는지 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'reflect', label: '반영 비율과 자기 진단', lead: '학생이 3차시에 표시한 나의 답변 비율과 보완할 점 체크가 점수, 실제 글, AI 대화 태그와 어떻게 이어지는지 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'answers', label: '확신·증명법·체크', lead: '학생이 활동지에 표시한 확신(별), 체크한 증명 방법, 보완할 점 체크가 차시마다 어떻게 달라졌고 점수·실제 증명법과 어떻게 이어지는지 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'chat', label: 'AI 대화 분석', lead: '2차시에 학생이 MIZOU와 나눈 대화를 얼마나, 어떻게 썼는지 선생님이 붙인 태그와 옮겨 적은 방법, 메모로 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'open', label: '서술 답', lead: '학생이 글로 쓴 답을 비슷한 뜻끼리 묶어 보고, 답의 길이와 점수·반영 비율, 반별 차이를 봅니다. 위에서부터 핵심 결과, 질문별 그래프와 표, 용어 설명 순서입니다.' },
  { id: 'quality', label: '채점 품질', lead: '채점자끼리 점수가 얼마나 같은지, 증명 판독이 맞았는지, AI 채점 제안이 확정 점수와 얼마나 같은지 봅니다.' },
];
export const analysisHref = (tab) => `#/admin/paper/analysis${tab && tab !== 'overview' ? `/${tab}` : ''}`;

const menuNav = (tab) => `<nav class="an-menu" aria-label="연구 분석 메뉴"><ul>${MENU.map((m) => `<li><a href="${analysisHref(m.id)}"${m.id === tab ? ' class="is-on" aria-current="page"' : ''}>${escapeHtml(m.label)}</a></li>`).join('')}</ul></nav>`;

/** 채점자끼리 얼마나 같은지 */
function raterSection(items) {
  const r = raterPairs(items);
  return `<section class="panel" aria-labelledby="pa-raters">
    <h2 id="pa-raters" class="section-title">채점자 간 일치도</h2>
    <p class="meta">두 채점자가 모두 채점을 끝낸 증명만 비교합니다. 채점한 수는 ${r.counts.map((x) => `${escapeHtml(x.label)} ${x.n}개`).join(', ')}입니다.</p>
    ${r.pairs.length ? r.pairs.map((p) => `<h3 class="grade-sub__title">${escapeHtml(p.a.label)}와 ${escapeHtml(p.b.label)} (${p.n}개)</h3>
      ${table(['채점 기준', '점수가 같은 비율', '가중 카파'], p.criteria.map((c) => [c.title, c.exact == null ? '–' : `${Math.round(c.exact * 100)}%`, c.kappa == null ? '계산할 수 없음' : c.kappa.toFixed(2)]), `${p.a.label}와 ${p.b.label}의 일치도`)}
      <p class="meta">합계가 같은 비율은 ${Math.round(p.exactTotal * 100)}%이고, 합계 차이의 평균(절댓값)은 ${fmt(p.meanDiff)}점입니다.</p>`).join('') : '<p class="empty-text">두 채점자가 모두 채점한 증명이 아직 없습니다.</p>'}
    <p class="meta">같은 사람이 두 자리에서 채점했다면 채점자 간 일치도가 아니라 같은 사람의 채점이 얼마나 일관적인지를 뜻합니다(채점자 내 일치도). 채점자 1은 차시와 연구 번호를 보고 채점했으며 AI 채점을 봤을 수도 있습니다. 점수가 거의 모두 같으면 카파가 낮게 나오거나 계산되지 않을 수 있습니다.</p>
  </section>`;
}

function qualitySection(items) {
  const r = readingSummary(items);
  const ai = aiAgreement(items);
  const line = (x) => (x ? `${x.n}개 중 합계가 같은 것 ${x.same}개, 1점 이내 ${x.near}개, 평균 차이(AI − 선생님) ${signed(x.diff)}점` : '아직 없습니다');
  return `<section class="panel" aria-labelledby="pa-quality">
    <h2 id="pa-quality" class="section-title">판독과 AI 채점 살펴보기</h2>
    <div class="an-charts">
      ${barList({ title: `증명 판독 확인 결과 (채점한 ${r.n}개)`, rows: r.rows.map((x) => ({ label: x.label, value: x.count, sub: r.n ? `${Math.round((x.count / r.n) * 100)}%` : '' })), unit: '개', wide: true })}
      <dl class="paper-facts"><div><dt>AI 제안과 확정한 점수</dt><dd>${line(ai.after)}</dd></div>
        <div><dt>AI 제안과, 제안을 보기 전에 매긴 점수</dt><dd>${line(ai.before)}</dd></div></dl>
    </div>
    <p class="meta">AI 제안을 본 뒤 확정한 점수는 제안의 영향을 받았을 수 있습니다. AI가 얼마나 정확한지 보려면 제안을 보기 전에 매긴 점수와 비교하세요.</p>
  </section>`;
}

// ── 한눈에 보기 ──
function overview(all, items, view, usable) {
  const card = (tab, tiles, line) => `<article class="panel an-card" aria-labelledby="ov-${tab}">
      <div class="section-head"><h2 id="ov-${tab}" class="section-title">${escapeHtml(MENU.find((m) => m.id === tab).label)}</h2><a class="button button--ghost button--small" href="${analysisHref(tab)}">자세히 보기</a></div>
      ${statTiles(tiles)}
      ${line ? `<p class="meta">${line}</p>` : ''}
    </article>`;
  const graded = items.filter((i) => isGraded(i.id)).length;
  const confirmed = items.filter((i) => isConfirmed(i.id)).length;
  const pair = raterPairs(items).pairs[0];
  return `<div class="an-overview">
    ${surveyOverviewCard(paperStats('survey'), paperSurveys(), analysisHref('survey'))}
    ${scoreOverviewCard(items, view.source, analysisHref('score'))}
    ${reflectOverviewCard(all, view, usable, analysisHref('reflect'))}
    ${answerOverviewCard(all, view, usable, analysisHref('answers'))}
    ${chatOverviewCard(all, view, analysisHref('chat'))}
    ${openOverviewCard(all, view, usable, analysisHref('open'))}
    ${card('quality', [
      { label: '채점을 끝낸 증명', value: `${graded}개`, sub: `${items.length}개 중 (채점자 1)` },
      { label: '답을 확인한 활동지', value: `${confirmed}개`, sub: `${items.length}개 중` },
      { label: '두 채점자가 함께 채점', value: pair ? `${pair.n}개` : '0개', sub: pair ? `합계가 같은 비율 ${Math.round(pair.exactTotal * 100)}%` : '' },
    ], '')}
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
const view = { klass: 'all', confirmed: false, source: 'r1', surveySet: 'all', openQ: PAPER_OPEN[0].id, openEdit: false, prop: 'all' };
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
      const onProp = view.prop === 'all' ? items : items.filter((i) => i.prop === view.prop);
      const open = [...root.querySelectorAll('details[open]')].map(foldKey);
      const menu = MENU.find((m) => m.id === tab);
      const body = {
        overview: () => overview(all, items, view, usable),
        survey: () => surveySection(paperStats('survey'), paperSurveys(), view.surveySet),
        score: () => scoreSection(all, view, usable),
        reflect: () => reflectSection(all, view, usable),
        answers: () => answerSection(all, view, usable),
        open: () => openSection(all, view, run, usable),
        chat: () => chatSection(all, view),
        quality: () => `${raterSection(items)}${qualitySection(items)}`,
      }[tab]();
      root.innerHTML = `<div class="page page--teacher page--analysis page--paper page--dash">
        ${paperChrome('analysis', '종이 활동지와 사전·사후 설문의 결과를 주제별로 봅니다. 관리자만 볼 수 있습니다.')}
        ${menuNav(tab)}
        <p class="an-lead">${escapeHtml(menu.lead)}</p>
        ${['survey', 'score', 'reflect', 'answers', 'chat', 'open'].includes(tab) ? '' : filterBar(view, items)}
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
