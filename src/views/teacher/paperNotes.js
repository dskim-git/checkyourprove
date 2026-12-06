// 연구 분석의 분석 풀이 글(paper*Notes.js)은 한글이 많아 크므로(넣으면 관리자 묶음이 500kB를 넘음) 연구 분석을 열 때 따로 불러온다(2026-12-06).
// 화면은 paperNote(탭, 함수 이름, …값)로 부르고, 아직 불러오지 않았으면 null이라 접는 칸을 그리지 않는다.
// paperAnalysisView.js가 loadPaperNotes()가 끝나면 다시 그린다.
// 풀이 글이 쓰는 공용 값은 불러오기 직전에 paperNotesKit.js의 상자에 넣어 준다(까닭은 그 파일).

import { PAPER_METHODS, PAPER_SOURCES } from '../../data/paperStudy.js';
import { ACTUAL_METHOD_OPTIONS, RUBRIC_TOTAL } from '../../data/rubric.js';
import { kappaWord } from '../../services/paperQualityStats.js';
import { MIN_TEST } from '../../services/paperScoreStats.js';
import { effectWord, LINK_MIN } from '../../services/paperSurveyStats.js';
import { josa, percentText } from '../../ui/dashboard.js';
import { kit } from './paperNotesKit.js';

const notes = {};
let loading = null;

/** 풀이 글을 한 번만 불러온다 */
export function loadPaperNotes() {
  Object.assign(kit, { ACTUAL_METHOD_OPTIONS, PAPER_METHODS, PAPER_SOURCES, RUBRIC_TOTAL, kappaWord, MIN_TEST, effectWord, LINK_MIN, josa, percentText });
  loading ??= import('./paperNotesAll.js').then((all) => {
    Object.assign(notes, all);
  }).catch((error) => {
    loading = null; // 다음에 화면을 열 때 다시 시도한다. 풀이가 없어도 분석은 그대로 보인다
    throw error;
  });
  return loading;
}

export const paperNotesReady = () => Boolean(notes.survey);

/** 풀이 하나를 만든다. 아직 불러오지 않았으면 null */
export const paperNote = (tab, name, ...args) => notes[tab]?.[name]?.(...args) ?? null;
