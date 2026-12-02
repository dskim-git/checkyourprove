// AI 요청 중계 서버 함수 (로드맵 5-1, 2026-11-29 사용자 결정)
// POST /api/ai  { action, ...값 }  (Authorization: Bearer <Firebase ID 토큰>)
//
// 브라우저는 OpenRouter를 직접 부르지 않는다. 이 함수가 사용자·권한·활동 상태·요청 한도를 확인하고, 시스템 지침(프롬프트)을
// 서버에서 조립해 OpenRouter를 부른 뒤, 실제 입력·답·모델·프롬프트 버전·토큰·비용을 서버만 쓰는 기록에 남긴다(AGENTS.md 4절).
// 제공처: OpenRouter(OPENROUTER_API_KEY) 또는 Upstage 직접(UPSTAGE_API_KEY, 모델 값 'upstage:이름'). api/_lib/llm.js가 가려 부른다.
// 부를 수 있는 모델(키가 있는 제공처)이 없으면 더미 AI(services/mockAiService.js)로 답한다(모델 'mock').
//
// Firestore (모두 서버만 씀)
//   settings/ai                 { models: {용도: {model, fallback}}, limits: {...}, updatedAt }   교사·관리자가 읽음
//   settings/prompts            { overrides: {프롬프트 id: {version, template, editedAt, by}} }      읽기 막음(관리자는 이 함수로)
//   aiHistory/{자동}            { at, by, kind('model'|'limits'|'prompt'), ... }                  모델·한도·프롬프트 바꾼 기록
//   aiUsage/{uid}               { date(한국 날짜), research, practice, teacher }                    본인이 읽음
//   aiDaily/{날짜}              { calls, costUsd, promptTokens, completionTokens }
//   sessions/{회차}.aiModels    { research: {model, fallback}, fixedAt }   회차를 만들 때(또는 첫 대화 때) 고정
//   sessions/{회차}/aiLogs/{자동} 연구 모드 대화 기록(담당 교사·관리자가 읽음)
//   practiceAiLogs/{자동}       증명 연습 AI 기록(단계 점검·코치·채점, 관리자가 읽음) — 5-3
//   advisorLogs/{자동}          모델 상담 챗봇 기록(관리자만, 서버만 씀) — 5-2
//   teacherAiLogs/{자동}        교사 보조 기록(채점 제안·대화 태그 제안, 관리자가 읽음) — 5-4

import { db, fieldValue, handler, HttpError } from './_lib/server.js';
import { listModels, AiError } from './_lib/openrouter.js';
import { aiDeadline, complete, providerKeys, testModel, isFallback } from './_lib/llm.js';
import { activePrompt, PROMPT_DEFAULTS, PROMPT_IDS, renderPrompt } from './_lib/prompts.js';
import { AI_LIMIT_FIELDS, AI_USES, aiLimits, aiModels, CLASS_LIMIT_KEYS, classDailyLimit, isModelId, kstDate, UPSTAGE_MODELS } from '../src/data/aiConfig.js';
import { getProblem } from '../src/data/problems/index.js';
import { BEYOND_CURRICULUM, CURRICULUM_SCOPE } from '../src/data/curriculum.js';
import { beyondCurriculum, classifyStudentMessage, guardReply, GUARDRAIL_VERSION } from '../src/services/researchGuardrails.js';
import { requestResearchChat as mockResearchChat } from '../src/services/mockAiService.js';
import { aiCoach, aiGrade, aiStepCheck } from './_lib/practiceAi.js';
import { markPass, stepProgress } from './_lib/verified.js';
import { parseRecommendation } from './_lib/advisor.js';
import { aiChatTagAssist, aiGradeAssist, aiOpenAssign, aiOpenGroups } from './_lib/teacherAi.js';
import { ASSIGN_BATCH, cleanAnswers, cleanGroups, GROUP_ANSWERS_MAX } from '../src/services/openGroups.js';

const now = () => new Date().toISOString();
const MAX_TURNS = 40;

async function me(token) {
  const snap = await db().doc(`users/${token.uid}`).get();
  if (!snap.exists) throw new HttpError(403, '계정 정보가 없어요. 다시 로그인해 주세요.');
  return snap.data();
}
async function audit(action, detail, by) {
  await db().collection('audit').add({ at: now(), action, detail: String(detail ?? ''), by: by ?? '' });
}
async function aiSettings() {
  const d = (await db().doc('settings/ai').get()).data() ?? {};
  return { models: aiModels(d.models), limits: aiLimits(d.limits) };
}
const promptOverrides = async () => (await db().doc('settings/prompts').get()).data()?.overrides ?? {};

/** 하루 한도: aiUsage/{uid}의 그 용도 수를 하나 올린다. 넘으면 429 */
async function countUsage(uid, use, limit) {
  const ref = db().doc(`aiUsage/${uid}`);
  const today = kstDate();
  await db().runTransaction(async (tx) => {
    const u = (await tx.get(ref)).data() ?? {};
    const used = u.date === today ? Number(u[use] ?? 0) : 0;
    if (used >= limit) throw new HttpError(429, `오늘 AI에게 보낼 수 있는 횟수(${limit}회)를 다 썼어요. 내일 다시 할 수 있어요. 쓴 내용은 그대로 남아 있어요.`);
    tx.set(ref, u.date === today ? { [use]: used + 1 } : { date: today, research: 0, practice: 0, teacher: 0, [use]: 1 }, { merge: true });
  });
}
async function checkBudget(limits) {
  const day = (await db().doc(`aiDaily/${kstDate()}`).get()).data();
  if (day && Number(day.costUsd ?? 0) >= limits.dailyBudgetUsd) {
    throw new HttpError(503, '오늘 AI 사용량이 정해 둔 한도에 닿아 잠시 멈췄어요. 선생님께 알려 주세요. 쓴 내용은 그대로 남아 있어요.');
  }
}
/**
 * 앱 전체의 하루 합계(문서 하나에 모두 더하므로 한꺼번에 몰리면 실패할 수 있다).
 * 저장하지 못해도 이미 받은 답은 보여 준다(2026-12-01 사용자 결정). 그만큼 비용이 적게 세어지므로 오류 종류만 남긴다.
 */
async function addDaily(usage) {
  const inc = fieldValue().increment;
  try {
    await db().doc(`aiDaily/${kstDate()}`).set({
      calls: inc(1), costUsd: inc(usage?.costUsd ?? 0), promptTokens: inc(usage?.promptTokens ?? 0), completionTokens: inc(usage?.completionTokens ?? 0),
    }, { merge: true });
  } catch (error) {
    console.error('[ai] 하루 합계를 저장하지 못함', error?.code ?? error?.name ?? '');
  }
}

const toKoreanError = (error) => {
  if (error instanceof HttpError) return error;
  if (error instanceof AiError) {
    return new HttpError(502, error.kind === 'timeout'
      ? 'AI가 너무 오래 답하지 않아요. 잠시 뒤 [다시 보내기]를 눌러 주세요. 쓴 내용은 그대로 남아 있어요.'
      : 'AI에 연결하지 못했어요. 잠시 뒤 [다시 보내기]를 눌러 주세요. 쓴 내용은 그대로 남아 있어요.');
  }
  return error;
};

// ── 연구 모드: AI와 탐구하기 2단계 대화 ──

/** 회차에 고정된 연구용 모델(없으면 지금 설정으로 고정한다) */
async function sessionModels(sref, settings) {
  return db().runTransaction(async (tx) => {
    const s = (await tx.get(sref)).data();
    if (s?.aiModels?.research?.model) return s.aiModels.research;
    const research = settings.models.research;
    tx.update(sref, { aiModels: { research, fixedAt: now() } });
    return research;
  });
}

function researchVars(problem) {
  const units = [...CURRICULUM_SCOPE.units, ...(problem.method === 'induction' ? [CURRICULUM_SCOPE.inductionUnit] : [])];
  const beyond = BEYOND_CURRICULUM.map(([, name]) => name).join(', ') + (problem.method === 'induction' ? '' : ', 수학적 귀납법');
  return { statement: problem.statement, units: units.join(' / '), beyond };
}

async function researchChat({ token, body }) {
  if (!token.role) throw new HttpError(403, '가입이 승인된 뒤에 쓸 수 있어요.');
  const sid = String(body.sessionId ?? '');
  const sref = db().doc(`sessions/${sid}`);
  const session = (await sref.get()).data();
  if (!session) throw new HttpError(404, '그런 회차가 없어요.');
  const teaches = token.role === 'admin' || (token.role === 'teacher' && session.teacherUids?.includes(token.uid));
  const member = (await sref.collection('members').doc(token.uid).get()).exists;
  if (!member && !teaches) throw new HttpError(403, '이 회차에 들어온 사람만 쓸 수 있어요.');
  if (session.open === false || !(session.stagesOpen ?? []).includes(2)) throw new HttpError(403, '선생님이 아직 2단계를 열지 않았어요.');
  const record = (await sref.collection('records').doc(token.uid).get()).data() ?? {};
  if (record.stages?.['2']?.submittedAt) throw new HttpError(409, '2단계를 이미 제출해서 더 대화할 수 없어요.');
  const allowed = record.propositionIds?.length ? record.propositionIds : session.propositionIds ?? [];
  const problem = allowed.includes(body.propositionId) ? getProblem(body.propositionId) : null;
  if (!problem) throw new HttpError(400, '이 회차의 명제가 아니에요.');

  const settings = await aiSettings();
  const { limits } = settings;
  const turns = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => (m?.role === 'student' || m?.role === 'ai') && typeof m.text === 'string')
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, text: m.text.slice(0, Math.max(limits.maxChars, 4000)) }));
  const last = turns.at(-1);
  if (!last || last.role !== 'student' || !last.text.trim()) throw new HttpError(400, '보낼 메시지가 없어요.');
  if (last.text.length > limits.maxChars) throw new HttpError(400, `메시지는 ${limits.maxChars}자까지 보낼 수 있어요. 나누어 보내 주세요.`);

  // 가드레일(서버에서 다시): 증명 관련이 아니면 AI를 부르지 않고 정해진 안내로 답한다(한도에 세지 않음)
  const verdict = classifyStudentMessage(last.text, problem);
  if (verdict.category !== 'proof') {
    return { ok: true, text: guardReply(verdict, problem), guard: verdict.category, guardVersion: GUARDRAIL_VERSION, model: null };
  }

  const klass = session.classId ? (await db().doc(`classes/${session.classId}`).get()).data() : null;
  await checkBudget(limits);
  await countUsage(token.uid, 'research', classDailyLimit('researchPerDay', limits, klass?.aiLimits));
  const fixed = await sessionModels(sref, settings);
  const prompt = activePrompt('research', await promptOverrides());
  const system = renderPrompt(prompt.template, researchVars(problem));
  const messages = [{ role: 'system', content: system }, ...turns.map((m) => ({ role: m.role === 'student' ? 'user' : 'assistant', content: m.text }))];

  let answer;
  let retried = false;
  try {
    const models = [fixed.model, fixed.fallback];
    const deadline = aiDeadline(); // 다시 만들기까지 합쳐
    answer = await complete({ models, messages, maxTokens: limits.maxOutputTokens, deadline });
    if (!answer) {
      const mock = await mockResearchChat({ input: { propositionId: problem.id, messages: turns } });
      answer = { text: mock.text, model: 'mock', usage: { promptTokens: 0, completionTokens: 0, costUsd: 0 } };
    } else {
      // 답에 교육과정 밖 표현이 있으면 한 번 다시 만든다
      if (beyondCurriculum(answer.text, problem).length) {
        retried = true;
        const again = await complete({
          models,
          maxTokens: limits.maxOutputTokens,
          deadline,
          messages: [...messages, { role: 'assistant', content: answer.text }, { role: 'user', content: `(시스템 안내) 방금 답에 교육과정 밖의 개념(${beyondCurriculum(answer.text, problem).join(', ')})이 들어 있어요. 규칙 3·4에 맞게 범위 안의 개념만으로 다시 답하세요.` }],
        }).catch(() => null);
        if (again) answer = { ...again, usage: { promptTokens: (answer.usage.promptTokens ?? 0) + (again.usage.promptTokens ?? 0), completionTokens: (answer.usage.completionTokens ?? 0) + (again.usage.completionTokens ?? 0), costUsd: (answer.usage.costUsd ?? 0) + (again.usage.costUsd ?? 0) } };
      }
    }
  } catch (error) {
    // AI가 답하지 못했으면 쓴 횟수를 돌려준다
    await db().doc(`aiUsage/${token.uid}`).set({ research: fieldValue().increment(-1) }, { merge: true }).catch(() => {});
    await sref.collection('aiLogs').add({ uid: token.uid, propositionId: problem.id, at: now(), error: String(error?.message ?? error).slice(0, 300), requested: [fixed.model, fixed.fallback], promptId: prompt.id, promptVersion: prompt.version });
    throw toKoreanError(error);
  }
  const usedFallback = isFallback(answer, fixed.model);
  const curriculumFlags = beyondCurriculum(answer.text, problem);
  const log = await sref.collection('aiLogs').add({
    uid: token.uid, propositionId: problem.id, at: now(), mode: 'research', stage: 2,
    model: answer.model, requested: [fixed.model, fixed.fallback], usedFallback, promptId: prompt.id, promptVersion: prompt.version, promptEdited: prompt.edited,
    guardrail: GUARDRAIL_VERSION, input: turns, output: answer.text, usage: answer.usage, curriculumFlags, retried,
  });
  await addDaily(answer.usage);
  return { ok: true, text: answer.text, model: answer.model, usedFallback, promptVersion: prompt.version, logId: log.id, curriculumFlags, guard: null, guardVersion: GUARDRAIL_VERSION };
}

// ── 증명 연습: 단계 점검·AI 코치·채점 (5-3) ──
const PRACTICE = {
  practiceStepCheck: { kind: 'step-check', promptId: 'stepCheck', run: aiStepCheck },
  practiceCoach: { kind: 'coach', promptId: 'coach', run: aiCoach },
  practiceGrade: { kind: 'grade', promptId: 'grade', run: aiGrade },
};

async function practiceAction(action, { token, body }) {
  if (!token.role) throw new HttpError(403, '가입이 승인된 뒤에 쓸 수 있어요.');
  const spec = PRACTICE[action];
  const problem = getProblem(String(body.propositionId ?? ''));
  if (!problem?.steps?.length) throw new HttpError(400, '그런 명제가 없어요.');
  const user = await me(token);
  const [adminDoc, klass] = await Promise.all([
    db().doc('settings/admin').get(),
    user.classId ? db().doc(`classes/${user.classId}`).get() : null,
  ]);
  const classData = klass?.data() ?? null;
  // 수학적 귀납법은 관리자가 켰을 때만(앱 전체, 2026-11-30)
  if (problem.method === 'induction' && adminDoc.data()?.practice?.induction !== true) throw new HttpError(403, '지금은 수학적 귀납법 연습이 열려 있지 않아요.');
  const practiceAi = classData?.practice?.practiceAi ?? adminDoc.data()?.practice?.practiceAi ?? true;
  if (practiceAi === false) throw new HttpError(403, '지금은 증명 연습의 AI가 꺼져 있어요. 선생님께 여쭤보세요.');
  const settings = await aiSettings();
  const { limits } = settings;
  const input = {
    levelId: String(body.levelId ?? ''),
    stepIndex: Number(body.stepIndex ?? 0),
    studentStep: String(body.studentStep ?? ''),
    previousSteps: (Array.isArray(body.previousSteps) ? body.previousSteps : []).slice(0, problem.steps.length).map((t) => String(t ?? '').slice(0, limits.maxChars)),
    tries: Math.max(0, Math.min(20, Number(body.tries) || 0)),
    studentProof: String(body.studentProof ?? ''),
    round: Math.max(1, Math.min(50, Number(body.round) || 1)),
  };
  if (spec.kind === 'step-check') {
    if (!Number.isInteger(input.stepIndex) || input.stepIndex < 0 || input.stepIndex >= problem.steps.length) throw new HttpError(400, '단계 번호가 올바르지 않아요.');
    if (input.studentStep.length > limits.maxChars) throw new HttpError(400, `한 단계는 ${limits.maxChars}자까지 쓸 수 있어요.`);
  } else if (input.studentProof.length > limits.maxChars * 3) throw new HttpError(400, `증명은 ${limits.maxChars * 3}자까지 쓸 수 있어요.`);

  await checkBudget(limits);
  await countUsage(token.uid, 'practice', classDailyLimit('practicePerDay', limits, classData?.aiLimits));
  const { model, fallback } = settings.models.practice;
  const prompt = activePrompt(spec.promptId, await promptOverrides());
  let out;
  try {
    out = await spec.run({ problem, input, models: [model, fallback], prompt, maxTokens: limits.maxOutputTokens });
  } catch (error) {
    await db().doc(`aiUsage/${token.uid}`).set({ practice: fieldValue().increment(-1) }, { merge: true }).catch(() => {});
    await db().collection('practiceAiLogs').add({ uid: token.uid, at: now(), kind: spec.kind, propositionId: problem.id, error: String(error?.message ?? error).slice(0, 300), requested: [model, fallback], promptVersion: prompt.version });
    throw toKoreanError(error);
  }
  const usedModel = out.answer?.model ?? 'mock';
  const usage = out.answer?.usage ?? { promptTokens: 0, completionTokens: 0, costUsd: 0 };
  const r = out.result;
  await db().collection('practiceAiLogs').add({
    uid: token.uid, at: now(), kind: spec.kind, propositionId: problem.id, levelId: input.levelId,
    model: usedModel, requested: [model, fallback], usedFallback: isFallback(out.answer, model),
    promptVersion: prompt.version, promptEdited: prompt.edited, fallback: out.fallback ?? null,
    input: spec.kind === 'step-check' ? { stepIndex: input.stepIndex, studentStep: input.studentStep, previousSteps: input.previousSteps, tries: input.tries } : { studentProof: input.studentProof, round: input.round },
    output: out.answer?.text ?? null, verdict: r.verdict ?? (r.complete != null ? (r.complete ? 'complete' : 'incomplete') : null), score: r.score ?? null,
    mathIssues: r.mathIssues ?? [], usage,
  });
  await addDaily(usage);
  // 5-3b: 서버가 판단한 통과를 확인된 통과로 기록한다(인증·배지는 이것으로만 센다)
  let verified = null;
  if (spec.kind === 'step-check' && r.passed) {
    const missing = Array.isArray(body.missing) ? body.missing.map(Number) : null;
    verified = await stepProgress(token.uid, { levelId: input.levelId, problem, stepIndex: input.stepIndex, covers: r.covers, missing });
  } else if (spec.kind === 'coach' && r.complete) {
    verified = await markPass(token.uid, 'ai-coach', problem.id, 'ai');
  } else if (spec.kind === 'grade') {
    const passScore = classData?.practice?.soloPassScore ?? adminDoc.data()?.practice?.soloPassScore ?? 80;
    if (Number(r.score) >= passScore) verified = await markPass(token.uid, 'solo', problem.id, 'ai', { score: r.score });
  }
  return { ok: true, result: r, model: usedModel, promptVersion: prompt.version, fallback: out.fallback ?? null, verified };
}

// ── 교사 보조: 채점 제안·대화 태그 제안 (5-4) ──
const TEACHER = {
  teacherGradeAssist: { kind: 'grade-assist', promptId: 'gradeAssist', run: aiGradeAssist },
  teacherChatTagAssist: { kind: 'chat-tag-assist', promptId: 'chatTagAssist', run: aiChatTagAssist },
  // 수기 연구의 서술 답 묶기(관리자만, 2026-12-02): 답 글과 명제 번호만 받는다(연구 번호는 받지 않음)
  paperOpenGroups: { kind: 'open-groups', promptId: 'openGroups', run: aiOpenGroups, admin: true },
  paperOpenAssign: { kind: 'open-assign', promptId: 'openAssign', run: aiOpenAssign, admin: true },
};
const s200 = (v, max = 200) => String(v ?? '').slice(0, max);

async function teacherAction(action, { token, body }) {
  if (token.role !== 'admin' && token.role !== 'teacher') throw new HttpError(403, '교사만 쓸 수 있어요.');
  const spec = TEACHER[action];
  if (spec.admin && token.role !== 'admin') throw new HttpError(403, '관리자만 쓸 수 있어요.');
  const problem = spec.admin ? null : getProblem(String(body.propositionId ?? ''));
  if (!spec.admin && !problem?.steps?.length) throw new HttpError(400, '그런 명제가 없어요.');
  const settings = await aiSettings();
  const { limits } = settings;
  let input;
  if (spec.admin) {
    const question = s200(body.question, 100);
    const answers = cleanAnswers(body.answers, spec.kind === 'open-groups' ? GROUP_ANSWERS_MAX : ASSIGN_BATCH);
    if (!question || !answers.length) throw new HttpError(400, '묶을 답이 없어요.');
    input = { question, answers };
    if (spec.kind === 'open-assign') {
      input.groups = cleanGroups(body.groups);
      if (input.groups.length < 2) throw new HttpError(400, '묶음이 2개 이상 있어야 나눌 수 있어요.');
    }
  } else if (spec.kind === 'grade-assist') {
    const proofText = String(body.proofText ?? '');
    if (!proofText.trim()) throw new HttpError(400, '채점할 글이 없어요.');
    if (proofText.length > limits.maxChars * 3) throw new HttpError(400, `증명은 ${limits.maxChars * 3}자까지 보낼 수 있어요.`);
    const rubric = (Array.isArray(body.rubric) ? body.rubric : []).slice(0, 15).map((c) => ({
      id: s200(c?.id, 40), title: s200(c?.title), desc: s200(c?.desc, 600), max: Math.max(1, Math.min(10, Math.round(Number(c?.max) || 1))),
      levels: Object.fromEntries(Object.entries(c?.levels ?? {}).slice(0, 11).map(([k, v]) => [s200(k, 4), s200(v, 300)])),
    })).filter((c) => c.id);
    if (!rubric.length) throw new HttpError(400, '루브릭이 없어요.');
    input = { proofText, chosenMethod: s200(body.chosenMethod, 40), rubric, source: /ink/i.test(String(body.source ?? body.proofSource ?? '')) ? 'ink' : 'text' };
  } else {
    const messages = (Array.isArray(body.messages) ? body.messages : []).slice(0, 80)
      .filter((m) => m && (m.role === 'student' || m.role === 'ai'))
      .map((m) => ({ role: m.role, text: s200(m.text, 4000), topic: m.topic ? s200(m.topic, 30) : null, curriculumFlags: (Array.isArray(m.curriculumFlags) ? m.curriculumFlags : []).slice(0, 10).map((f) => s200(f, 60)) }));
    if (!messages.length) throw new HttpError(400, '대화가 없어요.');
    const tags = (Array.isArray(body.tags) ? body.tags : []).slice(0, 40)
      .map((t) => ({ id: s200(t?.id, 60), scope: ['student', 'ai', 'conversation'].includes(t?.scope) ? t.scope : 'student', label: s200(t?.label, 80), desc: s200(t?.desc, 400) }))
      .filter((t) => t.id);
    if (!tags.length) throw new HttpError(400, '태그 목록이 없어요.');
    input = { messages, tags };
  }
  await checkBudget(limits);
  await countUsage(token.uid, 'teacher', limits.teacherPerDay);
  const { model, fallback } = settings.models.teacher;
  const prompt = activePrompt(spec.promptId, await promptOverrides());
  let out;
  try {
    out = await spec.run({ problem, input, models: [model, fallback], prompt, maxTokens: Math.max(limits.maxOutputTokens, 3000) });
  } catch (error) {
    await db().doc(`aiUsage/${token.uid}`).set({ teacher: fieldValue().increment(-1) }, { merge: true }).catch(() => {});
    await db().collection('teacherAiLogs').add({ uid: token.uid, at: now(), kind: spec.kind, propositionId: problem?.id ?? null, error: String(error?.message ?? error).slice(0, 300), requested: [model, fallback], promptVersion: prompt.version });
    throw toKoreanError(error);
  }
  const usedModel = out.answer?.model ?? 'mock';
  const usage = out.answer?.usage ?? { promptTokens: 0, completionTokens: 0, costUsd: 0 };
  await db().collection('teacherAiLogs').add({
    uid: token.uid, at: now(), kind: spec.kind, propositionId: problem?.id ?? null, model: usedModel, requested: [model, fallback],
    promptVersion: prompt.version, promptEdited: prompt.edited, fallback: out.fallback ?? null, output: out.answer?.text ?? null, usage,
  });
  await addDaily(usage);
  return { ok: true, result: out.result, model: usedModel, promptVersion: prompt.version, fallback: out.fallback ?? null };
}

// ── 관리자: 용도별 모델, 한도, 프롬프트 ──

async function history(entry) {
  await db().collection('aiHistory').add({ at: now(), ...entry });
}

async function adminAction(action, { token, body }) {
  if (token.role !== 'admin') throw new HttpError(403, '관리자만 할 수 있어요.');
  const who = (await me(token)).researchId;
  switch (action) {
    case 'aiAdmin': {
      const [settings, overrides, hist, today] = await Promise.all([
        aiSettings(), promptOverrides(),
        db().collection('aiHistory').orderBy('at', 'desc').limit(60).get(),
        db().doc(`aiDaily/${kstDate()}`).get(),
      ]);
      return {
        ok: true,
        hasKey: providerKeys().openrouter,
        keys: providerKeys(),
        ...settings,
        prompts: PROMPT_IDS.map((id) => {
          const d = PROMPT_DEFAULTS[id];
          return { id, label: d.label, use: d.use, vars: d.vars, defaultVersion: d.version, defaultTemplate: d.template, ...activePrompt(id, overrides) };
        }),
        history: hist.docs.map((h) => h.data()),
        today: { date: kstDate(), ...(today.data() ?? { calls: 0, costUsd: 0 }) },
      };
    }
    case 'models':
      try {
        return { ok: true, models: await listModels(), upstage: UPSTAGE_MODELS };
      } catch {
        throw new HttpError(502, 'OpenRouter 모델 목록을 받지 못했어요. 잠시 뒤 다시 해 보세요.');
      }
    case 'advisorChat': {
      // 모델 상담 챗봇(5-2): 서버가 OpenRouter 목록·가격과 지금 모델을 지침에 넣고, 웹 검색으로 지표를 찾게 한다
      const settings = await aiSettings();
      await checkBudget(settings.limits);
      const list = await listModels().catch(() => []);
      const prompt = activePrompt('advisor', await promptOverrides());
      const system = renderPrompt(prompt.template, {
        current: AI_USES.map((u) => `${u.label}(${u.id}): ${settings.models[u.id].model} → 대체 ${settings.models[u.id].fallback || '없음'}`).join(' / '),
        upstage: UPSTAGE_MODELS.map((m) => `upstage:${m.id}(${m.name}, ${m.note})`).join(', '),
        models: list.length ? list.map((m) => `${m.id} ${m.inUsd.toFixed(2)}/${m.outUsd.toFixed(2)} ${m.context ? `${Math.round(m.context / 1000)}K` : ''}`).join('\n') : '(지금 OpenRouter 목록을 받지 못함)',
      });
      const turns = (Array.isArray(body.messages) ? body.messages : [])
        .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
        .slice(-20).map((m) => ({ role: m.role, content: m.text.slice(0, 4000) }));
      if (!turns.length || turns.at(-1).role !== 'user') throw new HttpError(400, '보낼 질문이 없어요.');
      const { model, fallback } = settings.models.advisor;
      let answer;
      try {
        answer = await complete({
          models: [model, fallback], messages: [{ role: 'system', content: system }, ...turns], maxTokens: 6000, temperature: 0.3,
          reasoning: { effort: 'low' }, ...(body.web ? { plugins: [{ id: 'web', engine: 'exa', max_results: 5 }] } : {}),
        });
      } catch (error) {
        throw toKoreanError(error);
      }
      if (!answer) throw new HttpError(503, '상담 챗봇 모델의 제공처 키가 서버에 없어요(OPENROUTER_API_KEY 또는 UPSTAGE_API_KEY).');
      const { text, recommendation } = parseRecommendation(answer.text, new Set(list.map((m) => m.id)));
      await addDaily(answer.usage);
      await db().collection('advisorLogs').add({
        at: now(), by: who, model: answer.model, promptVersion: prompt.version, web: Boolean(body.web), question: turns.at(-1).content,
        answer: answer.text, recommendation, sources: answer.sources ?? [], usage: answer.usage,
      });
      return { ok: true, text, recommendation, sources: answer.sources ?? [], model: answer.model, usage: answer.usage, promptVersion: prompt.version };
    }
    case 'testModel': {
      // 그 모델 하나에 짧은 질문을 보내 실제로 되는지 본다(키에 허용되지 않은 모델 등을 미리 알기)
      const id = String(body.model ?? '').trim();
      if (!isModelId(id)) throw new HttpError(400, '모델 식별자가 올바르지 않아요.');
      const r = await testModel(id);
      if (r.ok) await addDaily(r.usage);
      return { ok: true, test: r };
    }
    case 'saveAiModels': {
      const before = (await aiSettings()).models;
      const next = { ...before };
      const changed = [];
      for (const { id } of AI_USES) {
        const want = body.models?.[id];
        if (!want) continue;
        const model = String(want.model ?? '').trim();
        const fallback = String(want.fallback ?? '').trim();
        if (!isModelId(model) || (fallback && !isModelId(fallback))) throw new HttpError(400, `모델 식별자가 올바르지 않아요(${id}). 예: anthropic/claude-sonnet-5.5`);
        if (model !== before[id].model || fallback !== before[id].fallback) changed.push({ use: id, from: before[id], to: { model, fallback } });
        next[id] = { model, fallback };
      }
      if (!changed.length) return { ok: true, changed: 0 };
      await db().doc('settings/ai').set({ models: next, updatedAt: now() }, { merge: true });
      const reason = String(body.reason ?? '').slice(0, 2000);
      const source = body.source === 'advisor' ? 'advisor' : 'manual';
      for (const c of changed) await history({ by: who, kind: 'model', ...c, source, reason });
      await audit('AI 모델 변경', changed.map((c) => `${c.use}: ${c.from.model} → ${c.to.model}`).join(', '), who);
      return { ok: true, changed: changed.length };
    }
    case 'saveAiLimits': {
      const before = (await aiSettings()).limits;
      const next = { ...before };
      for (const f of AI_LIMIT_FIELDS) {
        if (body.limits?.[f.id] === undefined) continue;
        const v = Number(body.limits[f.id]);
        if (!Number.isFinite(v) || v < f.min || v > f.max) throw new HttpError(400, `${f.label}은(는) ${f.min}~${f.max} 사이로 정하세요.`);
        next[f.id] = f.step ? v : Math.round(v);
      }
      await db().doc('settings/ai').set({ limits: next, updatedAt: now() }, { merge: true });
      await history({ by: who, kind: 'limits', from: before, to: next });
      await audit('AI 요청 한도 변경', AI_LIMIT_FIELDS.filter((f) => before[f.id] !== next[f.id]).map((f) => `${f.label} ${before[f.id]} → ${next[f.id]}`).join(', '), who);
      return { ok: true };
    }
    case 'savePrompt': {
      const id = String(body.id ?? '');
      if (!PROMPT_DEFAULTS[id]) throw new HttpError(400, '그런 프롬프트가 없어요.');
      const template = String(body.template ?? '').trim();
      if (template.length < 20 || template.length > 20000) throw new HttpError(400, '프롬프트는 20자 이상 20,000자 이하로 써 주세요.');
      const stamp = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 16).replace(/[-:T]/g, '');
      const version = `${PROMPT_DEFAULTS[id].version.replace(/-\d{4}-\d{2}-\d{2}-\d+$/, '')}-edit-${stamp}`;
      await db().doc('settings/prompts').set({ overrides: { [id]: { version, template, editedAt: now(), by: who } } }, { merge: true });
      await history({ by: who, kind: 'prompt', id, version, template, note: String(body.note ?? '').slice(0, 500) });
      await audit('AI 프롬프트 고침', `${id} → ${version}`, who);
      return { ok: true, version };
    }
    case 'resetPrompt': {
      const id = String(body.id ?? '');
      if (!PROMPT_DEFAULTS[id]) throw new HttpError(400, '그런 프롬프트가 없어요.');
      await db().doc('settings/prompts').set({ overrides: { [id]: fieldValue().delete() } }, { merge: true });
      await history({ by: who, kind: 'prompt', id, version: PROMPT_DEFAULTS[id].version, reset: true });
      await audit('AI 프롬프트 기본으로', `${id} → ${PROMPT_DEFAULTS[id].version}`, who);
      return { ok: true, version: PROMPT_DEFAULTS[id].version };
    }
    default:
      return null;
  }
}

// ── 교사: 학급별 하루 한도 ──
async function setClassAiLimits({ token, body }) {
  if (token.role !== 'admin' && token.role !== 'teacher') throw new HttpError(403, '교사만 할 수 있어요.');
  const ref = db().doc(`classes/${String(body.classId ?? '')}`);
  const c = (await ref.get()).data();
  if (!c) throw new HttpError(404, '그런 학급이 없어요.');
  if (token.role !== 'admin' && !c.teacherUids?.includes(token.uid)) throw new HttpError(403, '이 학급의 담당 교사만 할 수 있어요.');
  const { limits } = await aiSettings();
  const next = { ...(c.aiLimits ?? {}) };
  for (const k of CLASS_LIMIT_KEYS) {
    if (body.limits?.[k] === undefined) continue;
    const v = body.limits[k];
    if (v === null || v === '') {
      delete next[k];
      continue;
    }
    const n = Math.round(Number(v));
    const max = Math.round(limits[k] * limits.classMaxMultiplier);
    if (!Number.isFinite(n) || n < 1 || n > max) throw new HttpError(400, `1~${max} 사이로 정하세요(관리자가 정한 최대치).`);
    next[k] = n;
  }
  await ref.update({ aiLimits: next });
  return { ok: true, aiLimits: next };
}

export default handler(async ({ body, token }) => {
  const action = String(body.action ?? '');
  if (action === 'researchChat') return researchChat({ token, body });
  if (action === 'setClassAiLimits') return setClassAiLimits({ token, body });
  if (PRACTICE[action]) return practiceAction(action, { token, body });
  if (TEACHER[action]) return teacherAction(action, { token, body });
  const r = await adminAction(action, { token, body });
  if (r) return r;
  throw new HttpError(400, '알 수 없는 요청이에요.');
});
