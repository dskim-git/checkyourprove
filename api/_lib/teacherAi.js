// 교사 보조 실제 AI (로드맵 5-4, 2026-11-29): 채점 제안(루브릭 기준별 점수·근거)과 대화 태그 제안.
// 제안은 참고용이며 교사가 최종 판단한다. 돌려주는 모양은 더미(services/mockGradeAssist.js, mockChatTagAssist.js)와 같다.
// AI 답을 JSON으로 읽지 못하면 더미 규칙의 결과를 쓴다(fallback: 'rules').

import { complete } from './llm.js';
import { renderPrompt } from './prompts.js';
import { parseJson } from './practiceAi.js';
import { fullProofText } from '../../src/data/proofModel.js';
import { getMethod } from '../../src/data/methods.js';
import { checkMath, issueLine } from '../../src/services/mathCheck.js';
import { assessProof } from '../../src/services/mockGradeAssist.js';
import { suggestChatTags } from '../../src/services/mockChatTagAssist.js';
import { cleanAssign, cleanGroups, ruleAssign, ruleGroups } from '../../src/services/openGroups.js';
import { RESEARCH_PROPOSITIONS } from '../../src/data/researchPropositions.js';

const str = (v, max = 600) => String(v ?? '').trim().slice(0, max);
const COMPLETENESS = ['complete', 'partial', 'none'];
const METHODS = ['direct', 'contrapositive', 'contradiction', 'cases', 'other', 'unclear'];

async function ask({ models, system, user, maxTokens }) {
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  const answer = await complete({ models, maxTokens, temperature: 0.1, messages });
  if (!answer) return null;
  let json = parseJson(answer.text);
  if (json) return { ...answer, json };
  const again = await complete({ models, maxTokens, temperature: 0, messages: [...messages, { role: 'assistant', content: answer.text }, { role: 'user', content: '방금 답을 지시한 JSON 한 개로만 다시 써 주세요.' }] }).catch(() => null);
  json = again ? parseJson(again.text) : null;
  const usage = { promptTokens: (answer.usage.promptTokens ?? 0) + (again?.usage.promptTokens ?? 0), completionTokens: (answer.usage.completionTokens ?? 0) + (again?.usage.completionTokens ?? 0), costUsd: (answer.usage.costUsd ?? 0) + (again?.usage.costUsd ?? 0) };
  return { ...(again ?? answer), usage, json };
}

/** 루브릭을 지침 글로 */
const rubricText = (rubric) => rubric.map((c) => {
  const levels = Object.entries(c.levels ?? {}).sort((a, b) => Number(b[0]) - Number(a[0])).map(([n, t]) => `    ${n}점: ${t}`).join('\n');
  return `- ${c.id} "${c.title}" (0~${c.max}점): ${c.desc ?? ''}${levels ? `\n${levels}` : ''}`;
}).join('\n');

/** 채점 제안. { result: { criteria, reasons, completeness, actualMethod, summary }, answer, fallback } */
export async function aiGradeAssist({ problem, input, models, prompt, maxTokens }) {
  const { proofText, chosenMethod, rubric, source } = input;
  const math = checkMath(proofText);
  const system = renderPrompt(prompt.template, {
    statement: problem.statement, chosenMethod: getMethod(chosenMethod)?.label ?? chosenMethod ?? '모름', exampleProof: fullProofText(problem),
    mathFindings: math.issues.length ? math.issues.map((i, n) => `${n + 1}) ${issueLine(i)}`).join(' ') : '없음',
    source: source === 'ink' ? '필기를 AI가 읽은 글(읽기 오류가 있을 수 있음)' : '키보드로 쓴 글', rubric: rubricText(rubric),
  });
  const answer = await ask({ models, system, user: `학생의 증명:\n${proofText}`, maxTokens });
  const c = answer?.json?.criteria;
  if (!c || typeof c !== 'object') return { result: assessProof({ problem, proofText, chosenMethod }), answer, fallback: 'rules' };
  const criteria = {};
  const reasons = {};
  rubric.forEach((r) => {
    const raw = c[r.id];
    const score = Math.round(Number(typeof raw === 'object' ? raw?.score : raw));
    criteria[r.id] = Number.isFinite(score) ? Math.max(0, Math.min(Number(r.max) || 0, score)) : 0;
    reasons[r.id] = str(typeof raw === 'object' ? raw?.reason : '') || '근거를 받지 못했어요.';
  });
  const j = answer.json;
  return {
    answer,
    result: {
      criteria,
      reasons,
      completeness: COMPLETENESS.includes(j.completeness) ? j.completeness : 'partial',
      actualMethod: METHODS.includes(j.actualMethod) ? j.actualMethod : 'unclear',
      summary: str(j.summary, 400),
      ...(math.issues.length ? { mathIssues: math.issues.map((i) => i.kind) } : {}),
    },
  };
}

const SCOPE_NAMES = { student: '학생 메시지', ai: 'AI 메시지', conversation: '대화 전체' };

/** 대화 태그 제안. { result: { messages: {번호: [{tag, reason}]}, conversation, summary }, answer, fallback } */
export async function aiChatTagAssist({ problem, input, models, prompt, maxTokens }) {
  const { messages, tags } = input;
  const system = renderPrompt(prompt.template, {
    statement: problem.statement,
    tags: tags.map((t) => `- ${t.id} [${SCOPE_NAMES[t.scope] ?? t.scope}] "${t.label}": ${t.desc ?? ''}`).join('\n'),
  });
  const transcript = messages.map((m, i) => `[${i}] ${m.role === 'student' ? '학생' : 'AI'}: ${m.text}`).join('\n');
  const answer = await ask({ models, system, user: `대화:\n${transcript}`, maxTokens });
  const j = answer?.json;
  if (!j || (typeof j.messages !== 'object' && !Array.isArray(j.conversation))) return { result: suggestChatTags({ messages }), answer, fallback: 'rules' };
  const byId = new Map(tags.map((t) => [t.id, t]));
  const scopeOk = (tagId, role) => {
    const t = byId.get(tagId);
    return t && (role ? t.scope === (role === 'student' ? 'student' : 'ai') : t.scope === 'conversation');
  };
  const out = {};
  Object.entries(j.messages ?? {}).forEach(([k, list]) => {
    const i = Number(k);
    const m = messages[i];
    if (!m || !Array.isArray(list)) return;
    const picks = list.filter((x) => scopeOk(x?.tag, m.role)).map((x) => ({ tag: x.tag, reason: str(x.reason, 300) }));
    if (picks.length) out[i] = picks;
  });
  const conversation = (Array.isArray(j.conversation) ? j.conversation : []).filter((x) => scopeOk(x?.tag, null)).map((x) => ({ tag: x.tag, reason: str(x.reason, 400) }));
  return { answer, result: { messages: out, conversation, summary: str(j.summary, 300) } };
}

// ── 수기 연구: 서술 답 묶기 (2026-12-02) ──
const NL = '\n';
const statements = () => RESEARCH_PROPOSITIONS.slice(0, 3).map((p, k) => `명제 ${k + 1}: ${p.statement}`).join(NL);
const answerLines = (answers) => answers.map((a) => `[${a.n}]${a.prop ? ` (명제 ${a.prop})` : ''} ${a.text}`).join(NL);

/** 1단계: 묶음 정하기. { result: { groups }, answer, fallback } */
export async function aiOpenGroups({ input, models, prompt, maxTokens }) {
  const { question, answers } = input;
  const system = renderPrompt(prompt.template, { question, statements: statements(), count: answers.length });
  const answer = await ask({ models, system, user: `학생들의 답:${NL}${answerLines(answers)}`, maxTokens });
  const groups = cleanGroups(answer?.json?.groups);
  if (groups.length < 2) return { result: { groups: ruleGroups(answers) }, answer, fallback: 'rules' };
  return { result: { groups }, answer };
}

/** 2단계: 답을 묶음에 나누기. { result: { assign: { n: 묶음 id } }, answer, fallback } */
export async function aiOpenAssign({ input, models, prompt, maxTokens }) {
  const { question, answers, groups } = input;
  const system = renderPrompt(prompt.template, { question, statements: statements(), groups: groups.map((g) => `- ${g.id} "${g.label}": ${g.desc}`).join(NL) });
  const answer = await ask({ models, system, user: `학생들의 답:${NL}${answerLines(answers)}`, maxTokens });
  const got = cleanAssign(answer?.json?.answers, answers, groups);
  if (!Object.keys(got).length) return { result: { assign: ruleAssign(answers, groups) }, answer, fallback: 'rules' };
  // AI가 빠뜨린 답은 규칙으로 채운다(몇 개를 채웠는지 알린다)
  const missing = answers.filter((a) => !(String(a.n) in got));
  return { result: { assign: { ...ruleAssign(missing, groups), ...got }, filled: missing.length }, answer };
}
