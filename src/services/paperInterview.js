// 수기 연구: 면담 후보 추천, 질문 예시, 면담 기록 CSV (관리자만)
// 유형과 기준값은 앱 수업과 같고(data/interview.js, 관리자 설정 > 연구 도구), 판정은 활동지에 맞춘다: 1단계 = 1차시, 2단계 = 2차시, 4단계 = 3차시.
// 자료가 없거나 채점 전이면 "해당 없음"이 아니라 "판단하지 못함"(pending)으로 남긴다. 조건 하나가 확실히 틀리면 나머지를 몰라도 해당 없음이다.

import { DEFAULT_CHAT_TAGS } from '../data/chatTags.js';
import { BAD_CHAT_TAGS, GOOD_CHAT_TAGS, INTERVIEW_CONSENTS, INTERVIEW_STATUS, interviewType, PAPER_EXTRA_THRESHOLDS } from '../data/interview.js';
import { PAPER_METHODS } from '../data/paperStudy.js';
import { DEFAULT_RUBRIC } from '../data/rubric.js';
import { chatProps, chatReview, openUncertain, paperChat, paperItem, paperItems, paperSurvey, paperValue, scoresFrom } from '../state/paperStore.js';
import { isNoneAnswer } from './classInsights.js';
import { aiShareOf } from './interviewCandidates.js';
import { mean, toCsv } from './paperAnalysis.js';
import { MEMO_THEMES, themeHits } from './paperMemoStats.js';
import { reflectRows } from './paperReflectStats.js';
import { clock, roleLabel } from './paperTranscript.js';
import { itemId, paperTotal, PROPS } from './paperStudents.js';

/** 추천의 상태. yes만 확실한 추천이다 */
export const MATCH_STATES = {
  yes: '',
  estimate: '추정: 애매한 판독을 확인하기 전',
  unchecked: '대화 확인 전',
  check: '확인 필요',
};
/** 판단하지 못한 까닭 */
export const PENDING_REASONS = {
  grade: '채점 전',
  absent: '활동지 없음',
  ratio: '반영 비율 없음',
  method: '체크한 증명법 없음',
  chat: '대화 없음',
  tag: '대화 확인 전',
  survey: '사전·사후 설문 중 없는 것이 있음',
  confidence: '확신(별) 표시 없음',
  checks: '보완할 점 체크 없음',
  text: '증명 글 없음',
};

const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const clean = (text) => String(text ?? '').replace(/\[(\?|지움|판독 불가)\]/g, '').replace(/\s+/g, ' ').trim();
const clip = (text, n = 50) => (clean(text).length > n ? `${clean(text).slice(0, n)}…` : clean(text));
const written = (text) => clean(text) && !isNoneAnswer(clean(text));
const methodNames = (ids) => ids.map((id) => PAPER_METHODS.find((m) => m.id === id)?.label ?? id).join(', ');
const methodsOf = (id) => (paperItem(id) ? paperValue(id, 'method') ?? [] : []);
const tagLabel = (id) => DEFAULT_CHAT_TAGS.find((t) => t.id === id)?.label ?? id;

// ── 참·거짓·모름 ── { v: true | false | null, why: [모르는 까닭] }
const known = (v) => ({ v, why: [] });
const unknown = (...why) => ({ v: null, why });
const not = (a) => ({ ...a, v: a.v == null ? null : !a.v });
const join = (list, stop) => {
  if (list.some((x) => x.v === stop)) return known(stop);
  return list.some((x) => x.v == null) ? unknown(...new Set(list.flatMap((x) => x.why))) : known(!stop);
};
const and = (...list) => join(list, false);
const or = (...list) => join(list, true);

/** 두 활동지에 체크한 증명법이 같은지. 여러 개를 체크했으면 정하지 않는다(multi) */
function sameMethod(a, b) {
  if (!paperItem(a) || !paperItem(b)) return unknown('absent');
  const [x, y] = [methodsOf(a), methodsOf(b)];
  if (!x.length || !y.length) return unknown('method');
  return x.length > 1 || y.length > 1 ? unknown('multi') : known(x[0] === y[0]);
}

/**
 * 학생 한 명의 면담 후보 판정.
 * 돌려줌: { matches: [{ type, prop(없으면 null), state, variant, tags, text }], pending: [{ type, prop, why: [까닭] }] }
 */
export function paperMatches(code, source, th) {
  const matches = [];
  const pending = [];
  const add = (type, prop, state, text, extra = {}) => matches.push({ type, prop, state, variant: null, tags: [], text: prop ? `명제 ${prop}: ${text}` : text, ...extra });
  const wait = (type, prop, why) => pending.push({ type, prop, why });

  PROPS.forEach((prop) => {
    const [i1, i2, i3] = [1, 2, 3].map((n) => itemId(code, n, prop));
    const [s1, s3] = [paperTotal(i1, source), paperTotal(i3, source)];
    const score = (id, total, test) => (!paperItem(id) ? unknown('absent') : total == null ? unknown('grade') : known(test(total)));
    const unsure = (key, ...ids) => ids.some((id) => openUncertain(id).includes(key));
    const high1 = score(i1, s1, (v) => v >= th.highMin);

    const t1 = and(score(i1, s1, (v) => v <= th.lowMax), score(i3, s3, (v) => v >= th.highMin));
    if (t1.v) add('t1', prop, 'yes', `1차시 ${fmt(s1)}점 → 3차시 ${fmt(s3)}점`);
    else if (t1.v == null) wait('t1', prop, t1.why);

    const share = paperItem(i3) ? aiShareOf(paperValue(i3, 'mine') ?? null) : null;
    const t2 = and(high1, !paperItem(i3) ? unknown('absent') : share == null ? unknown('ratio') : known(share >= th.aiShareMin));
    if (t2.v) add('t2', prop, unsure('mine', i3) ? 'estimate' : 'yes', `1차시 ${fmt(s1)}점, 최종 증명의 AI 반영 ${fmt(share)}%`);
    else if (t2.v == null) wait('t2', prop, t2.why);

    // 유형 3: 1차시가 높고, 증명법을 바꿨거나 점수가 떨어짐
    const changed = not(sameMethod(i1, i3));
    const dropped = and(score(i1, s1, () => true), score(i3, s3, (v) => s1 - v >= th.dropMin));
    const t3 = and(high1, or(changed, dropped));
    const both = `${methodNames(methodsOf(i1))} → ${methodNames(methodsOf(i3))}`;
    if (t3.v) {
      const parts = [...(changed.v ? [`체크한 증명법 ${both}`] : []), ...(dropped.v ? [`점수 ${fmt(s1)} → ${fmt(s3)}점`] : [])];
      add('t3', prop, !dropped.v && unsure('method', i1, i3) ? 'estimate' : 'yes', `1차시 ${fmt(s1)}점, ${parts.join(', ')}`, { variant: dropped.v ? 'drop' : 'method' });
    } else if (t3.v == null) {
      if (high1.v && changed.why.includes('multi')) add('t3', prop, 'check', `1차시 ${fmt(s1)}점, 증명법을 여러 개 체크함(${both})`, { variant: 'multi' });
      const why = t3.why.filter((w) => w !== 'multi');
      if (why.length) wait('t3', prop, why);
    }

    // 유형 5: AI의 증명법이 다른데도 3차시까지 1차시의 증명법을 유지함(점수는 "부정확한데도 고수"를 가를 때만 씀)
    const t5 = and(not(sameMethod(i1, i2)), sameMethod(i1, i3));
    const weak = s1 != null && s1 <= th.stickWeakMax;
    const scoreText = s1 == null ? '1차시 채점 전' : `1차시 ${fmt(s1)}점${weak ? '인데도 유지' : ''}`;
    if (t5.v) add('t5', prop, unsure('method', i1, i2, i3) ? 'estimate' : 'yes', `AI는 ${methodNames(methodsOf(i2))}, 1·3차시는 모두 ${methodNames(methodsOf(i1))}(${scoreText})`, { variant: weak ? 'weak' : null });
    else if (t5.v == null) {
      const why = t5.why.filter((w) => w !== 'multi');
      if (why.length) wait('t5', prop, why);
      else add('t5', prop, 'check', `증명법을 여러 개 체크함(1차시 ${methodNames(methodsOf(i1))}, AI ${methodNames(methodsOf(i2))}, 3차시 ${methodNames(methodsOf(i3))}; ${scoreText})`, { variant: 'multi' });
    }
  });

  // 유형 4: 선생님이 MIZOU 대화에 붙인 태그(AI가 제안한 태그는 쓰지 않음)
  const chat = paperChat(code);
  const review = chatReview(code);
  if (!chat) wait('t4', null, ['chat']);
  else {
    [...PROPS, null].forEach((prop) => {
      const own = chat.messages.map((m, i) => ({ ...m, i })).filter((m) => (prop ? chatProps(code, m.i).includes(prop) : !chatProps(code, m.i).length));
      const tagged = new Set([...own.flatMap((m) => review.tags?.[m.i] ?? []), ...(prop ? review.whole?.[prop] ?? [] : [])]);
      [['good', '잘 쓴 예', GOOD_CHAT_TAGS], ['bad', '못 쓴 예', BAD_CHAT_TAGS]].forEach(([variant, label, list]) => {
        const tags = list.filter((t) => tagged.has(t));
        if (!tags.length) return;
        const quote = own.find((m) => (review.tags?.[m.i] ?? []).includes(tags[0]));
        add('t4', prop, review.doneAt ? 'yes' : 'unchecked', `${label}, 태그 ${tags.map((t) => `"${tagLabel(t)}"`).join(', ')}${quote ? ` "${clip(quote.text, 40)}"` : ''}`, { variant, tags });
      });
    });
    if (!review.doneAt) wait('t4', null, ['tag']);
  }
  extraMatches(code, source, th, add, wait);
  return { matches, pending };
}

// ── 연구 결과로 더한 유형 7~13 (수기 연구만, 2026-12-06 사용자 요청) ──
const X = PAPER_EXTRA_THRESHOLDS;
const sign = (v, d = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;
const PAIRED = DEFAULT_RUBRIC.filter((c) => c.pair);
const MEMO = Object.fromEntries(MEMO_THEMES.map((t) => [t.id, t]));
const flatAnswers = (a) => Boolean(a) && new Set(a).size === 1;

/** 학생 한 명의 설문 전체 평균(20문항)과 변화. 둘 중 하나라도 없으면 null */
export function surveyChange(code) {
  const s = paperSurvey(code);
  if (!s?.pre || !s?.post) return null;
  const [pre, post] = [mean(s.pre), mean(s.post)];
  return { pre, post, diff: post - pre, flat: flatAnswers(s.pre) || flatAnswers(s.post) };
}

/** 증명 향상: 1차시와 3차시를 모두 채점한 명제의 (3차시 − 1차시) 평균. 없으면 null */
function proofImprove(code, source) {
  const gaps = PROPS.map((p) => [paperTotal(itemId(code, 1, p), source), paperTotal(itemId(code, 3, p), source)]).filter(([a, b]) => a != null && b != null).map(([a, b]) => b - a);
  return gaps.length ? { value: mean(gaps), n: gaps.length } : null;
}

function extraMatches(code, source, th, add, wait) {
  const unsure = (key, ...ids) => ids.some((id) => openUncertain(id).includes(key));

  // 유형 7·8: 설문과 증명
  const sv = surveyChange(code);
  const imp = proofImprove(code, source);
  const svText = sv ? `설문 평균 ${sv.pre.toFixed(2)} → ${sv.post.toFixed(2)}(${sign(sv.diff, 2)})` : '';
  const flatNote = sv?.flat ? ', 사전이나 사후에 20문항을 모두 같은 번호로 답함' : '';
  if (!sv) {
    wait('p7', null, ['survey']);
    wait('p8', null, ['survey']);
  } else {
    if (!imp) wait('p7', null, ['grade']);
    else if (sv.diff >= X.surveyUp - 1e-9 && imp.value <= 1e-9) add('p7', null, sv.flat ? 'check' : 'yes', `설문만 오름: ${svText}인데 증명 향상은 ${sign(imp.value)}점${flatNote}`, { variant: 'over' });
    else if (sv.diff <= -X.surveyDown + 1e-9 && imp.value >= X.improveMin - 1e-9) add('p7', null, sv.flat ? 'check' : 'yes', `증명만 나아짐: 증명은 ${sign(imp.value)}점 나아졌는데 ${svText}${flatNote}`, { variant: 'under' });
    if (sv.diff <= -X.surveyDrop + 1e-9) add('p8', null, sv.flat ? 'check' : 'yes', `${svText}${flatNote}`);
  }

  PROPS.forEach((prop) => {
    const [i1, i2, i3] = [1, 2, 3].map((n) => itemId(code, n, prop));
    const [s1, s2, s3] = [paperTotal(i1, source), paperTotal(i2, source), paperTotal(i3, source)];

    // 유형 9: 최종 증명의 확신과 점수
    if (!paperItem(i3)) wait('p9', prop, ['absent']);
    else {
      const conf = paperValue(i3, 'confidence');
      if (conf == null) wait('p9', prop, ['confidence']);
      else if (s3 == null) wait('p9', prop, ['grade']);
      else {
        const state = unsure('confidence', i3) ? 'estimate' : 'yes';
        if (conf >= X.confHigh && s3 <= th.lowMax) add('p9', prop, state, `확신이 높은데 점수가 낮음: 최종 증명에 별 ${conf}개, 점수는 ${fmt(s3)}점`, { variant: 'over' });
        else if (conf <= X.confLow && s3 >= th.highMin) add('p9', prop, state, `점수가 높은데 확신이 낮음: 최종 증명에 별 ${conf}개, 점수는 ${fmt(s3)}점`, { variant: 'under' });
      }
    }

    // 유형 10: "보완할 점을 찾지 못했다"와 1차시 채점
    if (!paperItem(i3) || !paperItem(i1)) wait('p10', prop, ['absent']);
    else {
      const checks = paperValue(i3, 'checks') ?? [];
      const scores = scoresFrom(i1, source);
      if (!checks.length) wait('p10', prop, ['checks']);
      else if (!scores) wait('p10', prop, ['grade']);
      else if (checks.includes('none')) {
        const lacks = PAIRED.filter((c) => scores[c.id] < c.max - 1e-9);
        if (lacks.length >= X.lacksMin) add('p10', prop, unsure('checks', i3) ? 'estimate' : 'yes', `"찾지 못했다"를 골랐지만 1차시에 부족한 기준 ${lacks.length}개(${lacks.map((c) => c.title).join(', ')})`);
      }
    }

    // 유형 11: 부족한 AI 증명(2차시가 "부정확"의 기준 이하)을 따랐나, 넘어섰나
    if (!paperItem(i2) || !paperItem(i3)) wait('p11', prop, ['absent']);
    else if (s2 == null || s3 == null) wait('p11', prop, ['grade']);
    else if (s2 <= th.stickWeakMax) {
      const share = aiShareOf(paperValue(i3, 'mine') ?? null);
      if (s3 >= th.highMin) add('p11', prop, 'yes', `넘어섬: AI 증명 ${fmt(s2)}점 → 최종 ${fmt(s3)}점${share == null ? '' : `, AI 반영 ${fmt(share)}%`}`, { variant: 'beyond' });
      else if (s3 <= th.stickWeakMax && share != null && share >= th.aiShareMin) add('p11', prop, unsure('mine', i3) ? 'estimate' : 'yes', `따름: AI 증명 ${fmt(s2)}점, 최종 ${fmt(s3)}점, AI 반영 ${fmt(share)}%`, { variant: 'follow' });
      else if (s3 <= th.stickWeakMax && share == null) wait('p11', prop, ['ratio']);
    }
  });

  // 유형 12: 표시한 반영 비율과 실제 글(연구 분석의 "표시한 비율은 실제 글과 맞았나"와 같은 계산)
  const own = paperItems().filter((i) => i.code === code);
  const rows = reflectRows(own, source);
  PROPS.forEach((prop) => {
    const r = rows.find((x) => x.prop === prop);
    const i3 = itemId(code, 3, prop);
    if (!paperItem(i3)) return wait('p12', prop, ['absent']);
    if (!r) return wait('p12', prop, ['ratio']);
    if (r.diff == null) return wait('p12', prop, ['text']);
    const state = unsure('mine', i3) || !r.confirmed ? 'estimate' : 'yes';
    const words = `내 글과 ${Math.round(r.own * 100)}%, AI 글과 ${Math.round(r.ai * 100)}% 겹침`;
    if (r.mine >= 7 - 1e-9 && r.diff < -X.overlapGap) add('p12', prop, state, `"나 ${r.pct}%"로 표시했지만 최종 증명은 ${words}`, { variant: 'over' });
    else if (r.mine <= 3 + 1e-9 && r.diff > X.overlapGap) add('p12', prop, state, `"나 ${r.pct}%"로 표시했지만 최종 증명은 ${words}`, { variant: 'under' });
  });

  // 유형 13: AI의 오류를 다룬 방식(선생님이 붙인 태그와 대화 메모. AI가 제안한 태그는 쓰지 않음)
  const chat = paperChat(code);
  const review = chatReview(code);
  if (!chat) return wait('p13', null, ['chat']);
  const state = review.doneAt ? 'yes' : 'unchecked';
  PROPS.forEach((prop) => {
    const part = chat.messages.map((m, i) => ({ ...m, i })).filter((m) => chatProps(code, m.i).includes(prop));
    const tags = new Set([...part.flatMap((m) => review.tags?.[m.i] ?? []), ...(review.whole?.[prop] ?? [])]);
    if (tags.has('point-error')) add('p13', prop, state, '잘 쓴 예: 태그 "AI 오류 지적"', { variant: 'point' });
    if (tags.has('led-by-ai')) add('p13', prop, state, '끌려감: 태그 "AI 주장에 끌려감"', { variant: 'led' });
    if (tags.has('ai-error') && !tags.has('point-error')) add('p13', prop, state, '놓침: AI 답에 오류 태그가 있지만 학생이 짚은 태그는 없음', { variant: 'missed' });
  });
  const note = String(review.note ?? '').trim();
  if (note) {
    const point = themeHits(note, MEMO.point);
    const rely = themeHits(note, MEMO.rely);
    if (point.length) add('p13', null, state, `잘 쓴 예: 대화 메모에 "${point.slice(0, 3).join('", "')}"(AI의 답을 따져 봄)`, { variant: 'point' });
    if (rely.length) add('p13', null, state, `끌려감: 대화 메모에 "${rely.slice(0, 3).join('", "')}"(AI의 답을 그대로 받아들임)`, { variant: 'led' });
  }
  if (!review.doneAt) wait('p13', null, ['tag']);
  return null;
}

/** 면담 질문 예시. id가 같으면 같은 질문이라 다시 넣어도 겹치지 않는다 */
export function paperQuestions(code, matches, types) {
  const qs = [];
  const add = (id, text, type = null, prop = null) => {
    if (!qs.some((q) => q.id === id)) qs.push({ id, text, source: 'auto', type, prop });
  };
  const note = (stage, prop, key) => (paperItem(itemId(code, stage, prop)) ? clean(paperValue(itemId(code, stage, prop), key)) : '');
  matches.filter((m) => types.includes(m.type)).forEach((m) => {
    const id = `auto-${m.type}${m.variant ? `-${m.variant}` : ''}-${m.prop ?? 'all'}`;
    const n = m.prop ? `명제 ${m.prop}` : 'AI와 대화할 때';
    const method = (stage) => methodNames(methodsOf(itemId(code, stage, m.prop)));
    const ask = (text, suffix = '') => add(`${id}${suffix}`, text, m.type, m.prop);
    if (m.variant === 'multi') add(`auto-multi-${m.prop}`, `${n}에서 증명 방법을 여러 개 체크했어요. 각각 증명의 어느 부분에서 쓴 방법인가요?`, m.type, m.prop);
    else if (m.type === 't1') {
      const stuck = note(1, m.prop, 'note');
      ask(`${n}에서 처음에는 ${written(stuck) ? `막힌 지점을 "${clip(stuck)}"(이)라고 썼는데` : '증명을 끝까지 쓰기 어려웠는데'}, 최종 증명은 완성했어요. AI 증명의 어떤 부분이 가장 도움이 되었나요?`);
      ask(`${n}을(를) AI 증명 없이 지금 다시 증명한다면 어디까지 혼자 쓸 수 있을 것 같나요?`, '-alone');
    } else if (m.type === 't2') {
      ask(`${n}에서 처음 쓴 증명도 거의 맞았는데, 최종 증명에는 AI 답을 ${fmt(aiShareOf(paperValue(itemId(code, 3, m.prop), 'mine')))}% 반영했다고 표시했어요. 내 증명보다 AI 증명을 많이 쓰기로 한 이유는 무엇인가요?`);
    } else if (m.type === 't3') {
      if (m.variant === 'drop') ask(`${n}의 최종 증명을 쓸 때 처음 증명에서 무엇을 고치거나 바꾸려고 했나요? 바꾼 뒤 증명이 더 좋아졌다고 생각하나요?`);
      else ask(`${n}에서 처음에는 ${method(1)}에 체크했는데 최종 증명에서는 ${method(3)}에 체크했어요. 증명 방법을 바꾼 이유는 무엇인가요?`);
    } else if (m.type === 't4') {
      const where = m.prop ? `${n}에서` : 'AI와 대화하면서';
      if (m.variant === 'good') ask(`${where} AI에게 증명의 단계를 나누어 질문했어요. 그렇게 물어본 이유는 무엇이고, 한 번에 증명을 받는 것과 무엇이 달랐나요?`);
      else if (m.tags.includes('shorten')) ask(`${where} AI에게 답을 짧게 해 달라고 했어요. 그렇게 요청한 이유는 무엇인가요? 짧아진 답에서 빠진 부분은 없었나요?`);
      else ask(`${where} 증명과 관계없는 이야기도 했어요. 그때 AI를 어떤 도구라고 생각하고 썼나요?`);
    } else if (m.type === 't5') {
      ask(`${n}에서 AI의 증명은 ${method(2)}이었는데, 최종 증명까지 처음에 체크한 ${method(1)}을(를) 유지했어요. 내 증명 방법을 유지한 이유는 무엇인가요?`);
      if (m.variant === 'weak') ask(`${n}에서 AI 증명과 내 증명을 비교할 때, 내 증명에서 보완할 점은 무엇이라고 생각했나요?`, '-compare');
    } else if (m.type === 'p7') {
      if (m.variant === 'over') ask('수업 뒤 설문에서는 AI를 이해하고 다루는 내 모습을 전보다 훨씬 높게 평가했어요. 어떤 경험 때문에 그렇게 느꼈나요? 증명을 쓸 때도 그 변화가 느껴졌나요?');
      else ask('증명은 처음보다 많이 나아졌는데, 수업 뒤 설문에서는 나를 전보다 낮게 평가했어요. 수업을 하면서 AI나 내 실력에 대해 새로 알게 된 점이 있나요?');
    } else if (m.type === 'p8') {
      ask('수업 뒤 설문에서 AI에 대한 답이 전보다 낮아졌어요. AI와 함께 증명해 보면서 어렵거나 실망스러웠던 순간이 있었나요? 아니면 AI를 보는 기준이 달라졌나요?');
    } else if (m.type === 'p9') {
      if (m.variant === 'over') ask(`${n}의 최종 증명에 확신을 높게 주었어요. 어떤 점 때문에 맞다고 확신했나요? 지금 다시 보면 빠진 부분이 있을까요?`);
      else ask(`${n}의 최종 증명은 잘 썼는데 확신은 낮게 주었어요. 어떤 부분이 마음에 걸렸나요?`);
    } else if (m.type === 'p10') {
      ask(`${n}에서 내 증명의 보완할 점을 "찾지 못했다"고 했어요. 그때 내 증명을 어떻게 점검했나요? 지금 다시 보면 고치고 싶은 곳이 있나요?`);
    } else if (m.type === 'p11') {
      if (m.variant === 'beyond') ask(`${n}에서 AI 증명에 부족한 점이 있었는데, 최종 증명은 더 잘 썼어요. AI 증명의 어떤 점이 부족하다고 보았고, 어떻게 고쳤나요?`);
      else ask(`${n}에서 최종 증명에 AI 증명을 많이 반영했어요. AI 증명이 맞다고 판단한 이유는 무엇인가요? 어떻게 확인했나요?`);
    } else if (m.type === 'p12') {
      if (m.variant === 'over') ask(`${n}에서 최종 증명에 "내 답"을 많이 썼다고 표시했어요. 내 답과 AI 답을 어떻게 나누어 생각했나요? AI 증명에서 가져온 문장도 내 것이라고 느낀 이유가 있나요?`);
      else ask(`${n}에서 AI 답을 많이 반영했다고 표시했는데, 최종 증명에는 처음 쓴 내 증명의 표현이 많이 남아 있어요. AI 답에서 무엇을 가져왔다고 생각했나요?`);
    } else if (m.type === 'p13') {
      const where = m.prop ? `${n}에 대해 AI와 대화할 때` : 'AI와 대화할 때';
      if (m.variant === 'point') ask(`${where} AI 답의 잘못된 점을 짚었어요. 무엇을 보고 이상하다고 느꼈나요?`);
      else if (m.variant === 'missed') ask(`${where} AI 답에 고쳐야 할 부분이 있었어요. 지금 다시 보면 어디가 이상한지 찾을 수 있나요? 그때 AI 답을 어떻게 확인했나요?`);
      else ask(`${where} AI의 설명을 그대로 받아들인 것처럼 보였어요. AI의 답을 믿을지 말지 어떻게 정했나요?`);
    }
  });
  if (types.includes('t6')) add('auto-t6-class', '이번 수업에서 AI와 함께 증명해 본 것에 대해 하고 싶은 이야기가 있나요?', 't6');
  // 공통: 막힌 지점의 해결, AI의 도움이 된 점 (각각 처음 하나)
  const stuckAt = PROPS.find((p) => paperItem(itemId(code, 3, p)) && written(note(1, p, 'note')));
  if (stuckAt) add(`auto-stuck-${stuckAt}`, `명제 ${stuckAt}에서 막힌 지점으로 쓴 "${clip(note(1, stuckAt, 'note'))}"은(는) 최종 증명에서 어떻게 해결했나요?`, null, stuckAt);
  const helpAt = PROPS.find((p) => written(note(3, p, 'helpful')));
  if (helpAt) add(`auto-helpful-${helpAt}`, `명제 ${helpAt}에서 AI의 도움이 된 점을 "${clip(note(3, helpAt, 'helpful'))}"(이)라고 썼어요. 조금 더 자세히 이야기해 줄 수 있나요?`, null, helpAt);
  return qs;
}

/** 면담 글 CSV: 말마다 한 줄. rows: 글이 있는 녹음. 연구 번호만 쓴다 */
export function paperTranscriptsCsv(rows) {
  return toCsv([['연구 번호', '녹음', '녹음한 때', '글 확인', '순서', '시작', '시작(초)', '끝(초)', '화자 번호', '말한 사람', '글'],
    ...rows.flatMap(({ id, code, createdAt, transcript: t }) => t.segments.map((s, i) => [code, id, createdAt, t.doneAt ? 'Y' : 'N', i + 1,
      clock(s.at), s.at / 1000, s.end / 1000, s.speaker, roleLabel(t.roles, s.speaker), s.text]))]);
}

/** 면담 기록 CSV: 질문마다 한 줄(질문이 없으면 학생 한 줄). rows: [{ code, klass, selection, record }]. 연구 번호만 쓴다 */
export function paperInterviewCsv(rows) {
  const head = ['연구 번호', '반', '면담 대상', '선정 유형', '선정 근거', '유형 6 이유', '상태', '면담 일시', '면담자',
    ...INTERVIEW_CONSENTS.map((c) => c.label), '질문 번호', '질문 출처', '질문 유형', '명제', '질문', '학생 답 메모', '전체 메모', '완료 시각', '고친 시각'];
  return toCsv([head, ...rows.flatMap(({ code, klass, selection, record }) => {
    const base = [code, klass, selection ? 'Y' : 'N', (selection?.types ?? []).map((id) => interviewType(id)?.n).join('; '),
      (selection?.reasons ?? []).map((r) => r.text).join(' / '), selection?.note ?? '',
      INTERVIEW_STATUS.find((s) => s.id === record?.status)?.label ?? '', record?.scheduledAt ?? '', record?.interviewer ?? '',
      ...INTERVIEW_CONSENTS.map((c) => record?.consent?.[c.id] ?? '')];
    const tail = [record?.memo ?? '', record?.doneAt ?? '', record?.updatedAt ?? ''];
    const qs = record?.questions ?? [];
    if (!qs.length) return [[...base, '', '', '', '', '', '', ...tail]];
    return qs.map((q, i) => [...base, i + 1, q.source === 'teacher' ? '교사' : '자동', interviewType(q.type)?.n ?? '', q.prop ?? '', q.text, q.answer ?? '', ...tail]);
  })]);
}
