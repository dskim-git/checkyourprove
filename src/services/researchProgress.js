// 연구 진행 현황 계산 (로드맵 6-4, 2026-11-30 사용자 결정): 회차 하나의 동의·설문·원리 활동, 단계 제출, 채점·대화 태그, 면담
// - 세는 사람(people)은 회차에 들어온 학생·일반인이다(교사의 미리보기 기록과 회차에서 뺀 학생은 넣지 않음).
// - 채점·태그·면담은 채점·태그·면담 화면과 같은 학생 기록(students)으로 센다. 점수는 다루지 않는다(블라인드 채점).
// - 설문은 연구에 참여하는 학생만 센다. 누가 동의하지 않았는지는 돌려주지 않고 수만 돌려준다.

import { chatTagRecord, scoreOf } from '../state/gradingStore.js';
import { recordOf, selectionOf } from '../state/interviewStore.js';
import { conversations, gradingTargets } from '../state/researchRoster.js';
import { sessionConfig } from '../state/sessionStore.js';
import { consentStatus } from './surveyAnalysis.js';

/**
 * 활동 하나의 진행
 * off: 이 회차에서 쓰지 않음, open: 교사가 열어 둠, missing: 아직 마치지 않은 사람 [{ uid, state }]
 */
const step = (people, { off = false, open = true, isDone, isStarted = () => false, stateOf = null }) => {
  if (off) return { off: true, open: false, total: 0, done: 0, started: 0, missing: [] };
  const left = people.filter((p) => !isDone(p));
  return {
    off: false,
    open,
    total: people.length,
    done: people.length - left.length,
    started: left.filter(isStarted).length,
    missing: left.map((p) => ({ uid: p.uid, state: stateOf?.(p) ?? (isStarted(p) ? '작성 중' : '시작 전') })),
  };
};

/**
 * @param {object} session
 * @param {{ uid: string, record: object | null }[]} people
 */
export function activityProgress(session, people) {
  const cfg = sessionConfig(session);
  const rows = people.map((p) => ({ uid: p.uid, record: p.record ?? {} }));
  const status = (p) => consentStatus({ session, record: p.record });
  const stage = (p, n) => p.record.stages?.[String(n)];
  const survey = (kind, open, stateOf) => step(rows.filter((p) => ['agreed', 'not-required'].includes(status(p))), {
    off: !cfg.surveyId,
    open,
    isDone: (p) => Boolean(p.record.surveys?.[kind]?.submittedAt),
    isStarted: (p) => Boolean(p.record.surveys?.[kind]),
    stateOf,
  });
  return {
    people: rows.length,
    consent: {
      ...step(rows, { off: !cfg.consentRequired, isDone: (p) => status(p) !== 'unanswered', stateOf: () => '답하지 않음' }),
      agreed: rows.filter((p) => status(p) === 'agreed').length,
      declined: rows.filter((p) => ['declined', 'withdrawn'].includes(status(p))).length,
    },
    pre: survey('pre', cfg.surveyPreOpen),
    principle: step(rows, {
      open: cfg.principleOpen,
      isDone: (p) => Boolean(p.record.principle?.finishedAt),
      isStarted: (p) => Boolean(p.record.principle),
    }),
    // 사후 설문은 4단계를 제출한 뒤에 할 수 있다
    post: survey('post', cfg.surveyPostOpen, (p) => (stage(p, 4)?.submittedAt ? null : '4단계 제출 전')),
    stages: Object.fromEntries([1, 2, 3, 4].map((n) => [n, step(rows, {
      open: (session.stagesOpen ?? []).includes(n),
      isDone: (p) => Boolean(stage(p, n)?.submittedAt),
      isStarted: (p) => Boolean(stage(p, n)),
    })])),
  };
}

/** 채점자마다 채점·대화 태그의 진행(점수 없이 수만). pending: 점수는 매겼지만 추가 확인이 남은 수(done에 들어 있음). pendingChecks는 채점 화면의 것(gradingParts) */
export function raterProgress(students, raters, pendingChecks) {
  const targets = gradingTargets(students);
  const convs = conversations(students);
  return raters.map((rater) => {
    const scored = targets.map((t) => ({ t, score: scoreOf(rater.id, t.key) })).filter((x) => x.score);
    return {
      rater,
      grading: {
        total: targets.length,
        done: scored.length,
        pending: scored.filter((x) => pendingChecks(x.t, x.score).length).length,
      },
      tags: { total: convs.length, done: convs.filter((c) => chatTagRecord(rater.id, c.key)?.doneAt).length },
    };
  });
}

/** 면담: 대상으로 정한 학생, 그중 마친 학생, 대상에서 뺐지만 마친 기록이 있는 학생 */
export function interviewProgress(students) {
  const done = (s) => recordOf(s.id)?.status === 'done';
  const selected = students.filter((s) => selectionOf(s.id));
  return {
    selected: selected.length,
    done: selected.filter(done).length,
    doneOthers: students.filter((s) => !selectionOf(s.id) && done(s)).length,
  };
}
