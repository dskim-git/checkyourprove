// 증명 연습의 실제 AI 점검·코치·채점 (로드맵 5-3, 2026-11-29 사용자 결정)
// 기준(사용자): 표현·철자는 너그럽게, 계산·전개·정의 오류는 반드시 바로잡고 고칠 방향을 구체적으로.
// - 식 검사기(src/services/mathCheck.js)를 먼저 돌려 AI에게 사실로 넘기고, 결과에도 그대로 붙인다(AI가 놓쳐도 통과하지 않음).
// - AI 답은 JSON. 읽지 못하면 더미 점검(services/mockProofChecker.js) 결과를 쓴다(fallback: 'rules').
// - 돌려주는 모양은 더미 점검과 같다(화면 코드를 바꾸지 않게).

import { aiDeadline, complete } from './llm.js';
import { renderPrompt } from './prompts.js';
import { getMethod } from '../../src/data/methods.js';
import { fullProofText, stepText } from '../../src/data/proofModel.js';
import { checkMath, issueLine } from '../../src/services/mathCheck.js';
import { attachMathIssues, coversMessage, requestCoachReview, requestGrade, requestStepCheck } from '../../src/services/mockProofChecker.js';

const findings = (issues) => (issues.length ? issues.map((i, n) => `${n + 1}) ${issueLine(i)}`).join(' ') : '없음');
const flowsOf = (problem) => problem.steps.map((s, i) => `${i + 1}. ${s.hint}`).join(' / ');
const methodLabel = (problem) => getMethod(problem.method)?.label ?? problem.method;

/** AI 답에서 JSON 하나를 꺼낸다(앞뒤 글·코드 울타리가 있어도) */
export function parseJson(text) {
  const s = String(text ?? '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(s.slice(a, b + 1));
  } catch {
    return null;
  }
}
const str = (v, max = 600) => String(v ?? '').trim().slice(0, max);

async function ask({ models, system, user, maxTokens }) {
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  const deadline = aiDeadline(); // JSON으로 다시 받는 것까지 합쳐
  const answer = await complete({ models, maxTokens, temperature: 0.2, messages, deadline });
  if (!answer) return null;
  const json = parseJson(answer.text);
  if (json) return { ...answer, json };
  // JSON 꼴이 아니면 한 번 더(그래도 안 되면 부르는 쪽이 규칙 점검을 쓴다)
  const again = await complete({ models, maxTokens, temperature: 0, deadline, messages: [...messages, { role: 'assistant', content: answer.text }, { role: 'user', content: '방금 답을 지시한 JSON 한 개로만 다시 써 주세요. 다른 글은 쓰지 마세요.' }] }).catch(() => null);
  const usage = {
    promptTokens: (answer.usage.promptTokens ?? 0) + (again?.usage.promptTokens ?? 0),
    completionTokens: (answer.usage.completionTokens ?? 0) + (again?.usage.completionTokens ?? 0),
    costUsd: (answer.usage.costUsd ?? 0) + (again?.usage.costUsd ?? 0),
  };
  return { ...(again ?? answer), usage, json: again ? parseJson(again.text) : null, retriedJson: true };
}

const STEP_MESSAGES = {
  pass: '좋아요! 이 단계에 필요한 내용이 잘 드러나 있어요.',
  partial: '방향이 맞아요. 이 단계는 통과로 인정할게요. 아래 내용을 더하면 더 탄탄한 증명이 됩니다.',
  fail: '아직 이 단계를 고칠 곳이 있어요. 아래를 보고 고쳐 보세요.',
};

/** 한 단계 점검. { result, answer(모델·사용량), fallback } */
export async function aiStepCheck({ problem, input, models, prompt, maxTokens }) {
  const { stepIndex, studentStep, previousSteps = [], tries = 0 } = input;
  const step = problem.steps[stepIndex];
  const math = checkMath(studentStep, { previous: previousSteps });
  const system = renderPrompt(prompt.template, {
    statement: problem.statement, method: methodLabel(problem), stepNumber: stepIndex + 1, stepGoal: step.hint,
    exampleStep: stepText(step),
    remaining: problem.steps.slice(stepIndex).map((s, k) => `${stepIndex + k + 1}번째: ${stepText(s)}`).join(' / '),
    previous: previousSteps.length ? previousSteps.map((t, i) => `${i + 1}) ${t}`).join(' ') : '(없음, 첫 단계)',
    tries, mathFindings: findings(math.issues),
  });
  const answer = await ask({ models, system, user: `학생이 쓴 ${stepIndex + 1}번째 단계:\n${studentStep}`, maxTokens });
  const j = answer?.json;
  if (!j || !['pass', 'partial', 'fail'].includes(j.verdict)) {
    return { result: await requestStepCheck({ input: { ...input, propositionId: problem.id } }), answer, fallback: 'rules' };
  }
  const verdict = math.issues.length ? 'fail' : j.verdict;
  // 이 글이 담은 예시 단계 수(학생마다 단계를 나누는 방법이 다르다). 틀린 곳이 있으면 쌓지 않으므로 1
  const left = problem.steps.length - stepIndex;
  const covers = verdict === 'fail' ? 1 : Math.max(1, Math.min(left, Math.round(Number(j.covers) || 1)));
  const fixes = [...math.issues.map(issueLine), ...(str(j.fix) && verdict !== 'pass' ? [str(j.fix)] : [])];
  return {
    answer,
    result: {
      verdict,
      passed: verdict !== 'fail',
      message: math.issues.length ? '식이나 정의에 바로잡을 곳이 있어요. 아래를 보고 고쳐 보세요.' : covers > 1 ? coversMessage(stepIndex, covers, problem.steps.length) : STEP_MESSAGES[verdict],
      good: str(j.good) ? [str(j.good)] : [],
      fixes,
      how: verdict === 'pass' ? '' : (str(j.hint) || step.hint),
      covers,
      ...(math.issues.length ? { mathIssues: math.issues.map((i) => i.kind) } : {}),
    },
  };
}

/** 흐름별 결과(AI) → 화면이 쓰는 items 모양 */
function flowItems(problem, flows, toItem) {
  return problem.steps.map((step, i) => {
    const f = (Array.isArray(flows) ? flows : []).find((x) => Number(x?.n) === i + 1) ?? {};
    return { stepNumber: i + 1, stepIndex: i, ...toItem(f, step) };
  });
}

export async function aiCoach({ problem, input, models, prompt, maxTokens }) {
  const { studentProof, round = 1 } = input;
  const math = checkMath(studentProof);
  const system = renderPrompt(prompt.template, {
    statement: problem.statement, method: methodLabel(problem), flows: flowsOf(problem), exampleProof: fullProofText(problem), round, mathFindings: findings(math.issues),
  });
  const answer = await ask({ models, system, user: `학생의 증명:\n${studentProof}`, maxTokens });
  const j = answer?.json;
  if (!j || !Array.isArray(j.flows)) return { result: await requestCoachReview({ input: { ...input, propositionId: problem.id } }), answer, fallback: 'rules' };
  let items = flowItems(problem, j.flows, (f, step) => {
    const verdict = f.status === 'ok' ? 'pass' : f.status === 'polish' ? 'partial' : 'fail';
    return {
      verdict, score: verdict === 'pass' ? 1 : verdict === 'partial' ? 0.75 : 0.3,
      where: verdict === 'pass' ? null : (str(f.where, 80) ? `내 증명의 "${str(f.where, 60)}" 부분` : `${step.hint.slice(0, 30)}…`),
      fixes: verdict === 'pass' ? [] : [str(f.comment)].filter(Boolean),
      how: verdict === 'pass' ? '' : (str(f.how) || step.hint),
    };
  });
  items = attachMathIssues(problem, studentProof, items);
  const weak = items.filter((i) => i.verdict === 'fail');
  const partial = items.filter((i) => i.verdict === 'partial');
  const complete = !weak.length;
  return {
    answer,
    result: {
      complete,
      summary: str(j.summary) || (complete ? '증명의 흐름이 모두 드러나 증명이 완성되었어요.' : '아래 "고칠 곳"을 보고 고친 뒤 다시 보여 주세요.'),
      strengths: str(j.strengths) ? [str(j.strengths)] : [],
      items: complete ? partial : [...weak, ...partial].sort((a, b) => a.stepNumber - b.stepNumber),
      suggestions: [],
    },
  };
}

export async function aiGrade({ problem, input, models, prompt, maxTokens }) {
  const { studentProof } = input;
  const math = checkMath(studentProof);
  const system = renderPrompt(prompt.template, {
    statement: problem.statement, method: methodLabel(problem), flows: flowsOf(problem), exampleProof: fullProofText(problem), mathFindings: findings(math.issues),
  });
  const answer = await ask({ models, system, user: `학생의 증명:\n${studentProof}`, maxTokens });
  const j = answer?.json;
  if (!j || !Array.isArray(j.flows)) return { result: await requestGrade({ input: { ...input, propositionId: problem.id } }), answer, fallback: 'rules' };
  let breakdown = flowItems(problem, j.flows, (f, step) => {
    const score = Math.max(0, Math.min(1, Number(f.score) || 0));
    const verdict = score >= 0.99 ? 'pass' : score >= 0.75 ? 'partial' : 'fail';
    return {
      verdict, score,
      where: verdict === 'pass' ? null : (str(f.where, 80) ? `내 증명의 "${str(f.where, 60)}" 부분` : null),
      fixes: verdict === 'pass' ? [] : [str(f.reason)].filter(Boolean),
      how: verdict === 'pass' ? '' : (str(f.how) || step.hint),
    };
  });
  breakdown = attachMathIssues(problem, studentProof, breakdown).map((item) => ({ ...item, stepIndex: item.stepNumber - 1 }));
  const score = Math.round((breakdown.reduce((s, i) => s + i.score, 0) / breakdown.length) * 100);
  const comment = str(j.summary) || (score >= 90 ? '증명의 흐름이 빠짐없이 잘 드러나 있습니다.' : '아래 표의 "고칠 점"을 확인해 보세요.');
  return { answer, result: { score, breakdown, comment } };
}
