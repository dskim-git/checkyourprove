// AI가 쓴 글의 거듭제곱 표기를 화면에서만 위 첨자로 보여 준다(2026-11-30 사용자 결정, KaTeX는 쓰지 않음)
// 예: "n^2" → "n²", "2^(k+1)" → "2ᵏ⁺¹"
// - 저장된 글, CSV, AI에 보내는 글은 바꾸지 않는다. 학생이 쓴 글과 교사 화면에도 쓰지 않는다.
// - HTML <sup>을 쓰지 않는다: 복사하면 "n2"가 되어 뜻이 바뀐다. 명제 데이터처럼 유니코드 위 첨자 글자를 쓴다.
// - textMatch.normalizeMath가 원래 표기로 되돌려 읽을 수 있을 때만 바꾼다(옮겨 적기 비교 결과가 달라지지 않게).
// - 뜻이 헷갈릴 수 있으면 그대로 둔다: n^2k, a^b^2, 2^(k+1)^2, 2^n!, x^2.5, x^10

import { normalizeMath, SUPERSCRIPTS } from '../services/textMatch.js';

const TO_SUPER = Object.fromEntries(Object.entries(SUPERSCRIPTS).map(([sup, plain]) => [plain, sup]));
TO_SUPER['−'] = TO_SUPER['-'];
const SUPER_CHARS = Object.keys(SUPERSCRIPTS).join('');

// 밑(글자·숫자·닫는 괄호·절댓값) 바로 뒤의 ^, 지수는 글자 하나 또는 괄호 하나(안에 괄호 없음)
const POWER = /\^(?:([0-9kmn])|\(([0-9kmn+\-−\s]{2,20})\))/g;
const BASE = /[0-9A-Za-z)\]|]$/;
// 지수 바로 뒤에 오면 어디까지가 지수인지 헷갈리는 것
const AFTER_CHAR = new RegExp(`^(?:[0-9A-Za-z^!_${SUPER_CHARS}]|\\.[0-9])`);
const AFTER_GROUP = new RegExp(`^[\\^!_${SUPER_CHARS}]`);

/** 밑이 다른 거듭제곱의 지수인가 (a^b^2의 b, 2^(k+1)^2의 (k+1)) */
function baseIsExponent(before) {
  if (/\^[0-9A-Za-z]+$/.test(before)) return true;
  if (!before.endsWith(')')) return false;
  let depth = 0;
  for (let i = before.length - 1; i >= 0; i -= 1) {
    if (before[i] === ')') depth += 1;
    else if (before[i] === '(') {
      depth -= 1;
      if (depth === 0) return before[i - 1] === '^';
    }
  }
  return true; // 짝이 맞지 않는 괄호는 건드리지 않는다
}

/** AI 글의 거듭제곱을 위 첨자 글자로. HTML이 아니라 글을 돌려주므로 쓰는 쪽에서 escapeHtml을 한다 */
export function prettyPowers(text) {
  const source = String(text ?? '');
  return source.replace(POWER, (match, single, group, offset) => {
    const before = source.slice(0, offset);
    const after = source.slice(offset + match.length);
    if (!BASE.test(before) || baseIsExponent(before) || (single ? AFTER_CHAR : AFTER_GROUP).test(after)) return match;
    const sup = [...(single ?? group).replace(/\s+/g, '')].map((c) => TO_SUPER[c]).join('');
    return normalizeMath(`x${sup}`) === normalizeMath(`x${match}`) ? sup : match;
  });
}
