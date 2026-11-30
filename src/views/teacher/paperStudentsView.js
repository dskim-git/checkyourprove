// 관리자 > 수기 연구 > 학생별 결과 (#/admin/paper/students, /students/P01)
// 점수, 활동지의 답, AI 대화, 사전·사후 설문을 학생마다 모아 본다. 없는 값은 0으로 세지 않는다.

import { RUBRIC_TOTAL } from '../../data/rubric.js';
import { studentSummaries, studentSummary, surveyResult } from '../../services/paperStudents.js';
import { paperSelection } from '../../state/paperInterviews.js';
import { onPaperChange, paperCodes } from '../../state/paperStore.js';
import { bindChartTips, dotPlot, statTiles } from '../../ui/charts.js';
import { breadcrumb, renderNotFound } from '../../ui/components.js';
import { paperChrome, withPaper } from './paperParts.js';
import {
  fmt, handleViewChange, interviewHref, propPanel, SCORE_SERIES, signed, studentHref, studentView, surveyPanel, viewPicker,
} from './paperStudentParts.js';

const SORTS = {
  code: ['연구 번호 순서', (a, b) => a.code.localeCompare(b.code)],
  improve: ['향상이 큰 순서', (a, b) => (b.improve ?? -99) - (a.improve ?? -99)],
  drop: ['향상이 작은 순서', (a, b) => (a.improve ?? 99) - (b.improve ?? 99)],
};
let sort = 'code';

/** 다른 탭에서 채점했을 때 다시 그린다. 고르는 중이면 그대로 두고, 스크롤과 펼친 칸을 지킨다 */
function keepPlace(root, draw) {
  const open = new Map([...root.querySelectorAll('details')].map((d, i) => [i, d.open]));
  const y = window.scrollY;
  draw();
  const list = [...root.querySelectorAll('details')];
  if (list.length === open.size) list.forEach((d, i) => { d.open = open.get(i); });
  window.scrollTo(0, y);
}

function mountView(root, draw) {
  const redraw = () => keepPlace(root, draw);
  draw();
  const stopTips = bindChartTips(root);
  const off = onPaperChange(() => {
    if (!root.contains(document.activeElement) || !document.activeElement.matches('select')) redraw();
  });
  const onChange = (event) => {
    const name = handleViewChange(event) ?? (event.target.name === 'sort' ? 'sort' : null);
    if (!name) return;
    if (name === 'sort') sort = event.target.value;
    redraw();
    root.querySelector(`[name="${name}"]`)?.focus({ preventScroll: true });
  };
  root.addEventListener('change', onChange);
  return () => {
    off();
    stopTips();
    root.removeEventListener('change', onChange);
  };
}

export function renderPaperStudents(root) {
  return withPaper(root, '학생별 결과', () => mountView(root, () => {
    const { source, klass } = studentView();
    const list = studentSummaries(source).filter((s) => klass === 'all' || String(s.klass) === klass).sort(SORTS[sort][1]);
    const survey = (s) => {
      const all = s.survey?.factors[0];
      return all ? `${fmt(all.pre, 2)} → ${fmt(all.post, 2)}${s.survey.resubmitted ? ' *' : ''}` : '–';
    };
    root.innerHTML = `<div class="page page--teacher page--paper">
      ${paperChrome('students', '학생마다 점수, 활동지의 답, AI 대화, 설문을 모아 봅니다. 연구 번호를 누르면 자세한 결과가 열립니다.')}
      <section class="panel" aria-labelledby="ps-list">
        <h2 id="ps-list" class="section-title">학생 ${list.length}명</h2>
        <div class="paper-filter">${viewPicker({ withClass: true })}<div class="field"><label class="field__label" for="ps-sort">순서</label>
          <select class="field__select" id="ps-sort" name="sort">${Object.entries(SORTS).map(([id, [label]]) => `<option value="${id}"${id === sort ? ' selected' : ''}>${label}</option>`).join('')}</select></div></div>
        <div class="table-wrap" role="region" aria-labelledby="ps-list" tabindex="0"><table class="data-table data-table--compact paper-table" data-students>
          <thead><tr><th scope="col">연구 번호</th><th scope="col">반</th><th scope="col">채점</th><th scope="col">1차시 → 3차시</th><th scope="col">향상</th><th scope="col">비교한 명제</th><th scope="col">확신 1 → 3차시</th><th scope="col">나의 반영 비율</th><th scope="col">보낸 말</th><th scope="col">설문 사전 → 사후</th><th scope="col">면담</th></tr></thead>
          <tbody>${list.map((s) => `<tr><th scope="row" class="num"><a href="${studentHref(s.code)}">${s.code}</a></th><td>${s.klass}반</td>
            <td class="num">${s.graded} / ${s.items.length}</td>
            <td class="num">${s.pairs ? `${fmt(s.before)} → ${fmt(s.after)}점` : '<span class="meta">비교할 점수 없음</span>'}</td>
            <td class="num">${signed(s.improve)}</td><td class="num">${s.pairs}개</td>
            <td class="num">${fmt(s.confidence[1])} → ${fmt(s.confidence[3])}</td>
            <td class="num">${s.mine == null ? '–' : `${Math.round(s.mine * 10)}%`}</td>
            <td class="num">${s.questions == null ? '–' : `${s.questions}개`}</td>
            <td class="num">${survey(s)}</td>
            <td>${paperSelection(s.code) ? `<a href="${interviewHref(s.code)}">면담 대상</a>` : '–'}</td></tr>`).join('')}</tbody>
        </table></div>
        <p class="meta">채점은 "채점한 활동지 / 낸 활동지"입니다(활동지 하나에 명제 하나). 1차시 → 3차시와 향상은 두 차시를 모두 채점한 명제만 비교한 평균(${RUBRIC_TOTAL}점 만점)이며, 비교한 명제가 학생마다 다를 수 있습니다. 확신과 반영 비율은 답한 것만 평균을 냈고, 확인하지 않은 판독이 들어 있을 수 있습니다. 설문은 5점 만점의 20문항 평균이고, * 표시는 사전 설문을 두 번 낸 학생입니다.</p>
      </section>
    </div>`;
  }));
}

export function renderPaperStudent(root, [code]) {
  return withPaper(root, '학생별 결과', () => {
    const codes = paperCodes();
    const at = codes.indexOf(code);
    if (at < 0) {
      renderNotFound(root);
      return null;
    }
    const link = (to, label) => (to ? `<a class="button button--ghost button--small" href="${studentHref(to)}">${label}: ${to}</a>` : '');
    return mountView(root, () => {
      const { source } = studentView();
      const s = studentSummary(code, source);
      const survey = surveyResult(code);
      const all = survey?.factors[0];
      root.innerHTML = `<div class="page page--teacher page--analysis page--paper">
        ${breadcrumb([{ label: '수기 연구', href: '#/admin/paper' }, { label: '학생별 결과', href: '#/admin/paper/students' }, { label: code }])}
        <header class="page-intro"><h1>${code} 학생의 결과</h1>
          <p class="grade-who"><span class="tag tag--strong">${s.klass}반</span>${paperSelection(code) ? '<span class="tag tag--mint">면담 대상</span>' : ''}</p>
          <nav class="an-nav" aria-label="학생 이동"><a class="button button--secondary button--small" href="${interviewHref(code)}">면담 화면 열기</a>${link(codes[at - 1], '이전')}${link(codes[at + 1], '다음')}</nav></header>
        ${viewPicker()}
        <section class="panel" aria-labelledby="ps-summary">
          <h2 id="ps-summary" class="section-title">한눈에 보기</h2>
          ${statTiles([
            { label: '채점한 활동지', value: `${s.graded} / ${s.items.length}`, sub: '낸 활동지 가운데' },
            { label: '평균 향상 (최종 − 나)', value: signed(s.improve), sub: s.pairs ? `명제 ${s.pairs}개: ${fmt(s.before)} → ${fmt(s.after)}점` : '1·3차시를 모두 채점한 명제가 없음' },
            { label: '나의 반영 비율 평균', value: s.mine == null ? '–' : `${Math.round(s.mine * 10)}%`, sub: '학생이 표시한 값' },
            { label: '설문 평균', value: all ? `${fmt(all.pre, 2)} → ${fmt(all.post, 2)}` : '–', sub: '사전 → 사후, 5점 만점' },
          ])}
          ${dotPlot({ title: '명제별 점수', rows: s.props.map((p) => ({ label: `명제 ${p.prop}`, values: p.totals })), max: RUBRIC_TOTAL, series: SCORE_SERIES, missing: '점수 없음' })}
          <p class="meta">최종 증명은 AI의 증명을 보고 썼으므로, 점수가 오른 것을 모두 증명 능력이 나아진 것으로 볼 수는 없습니다.</p>
        </section>
        ${s.props.map((p) => propPanel(code, p, source)).join('')}
        ${surveyPanel(survey)}
      </div>`;
    });
  });
}
