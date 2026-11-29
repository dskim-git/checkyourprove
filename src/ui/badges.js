// 증명법 배지 그리기 (2026-11-29): 증명법마다 다른 모양·상징(data/badges.js), 등급마다 재질 색(tokens.css의 --tier-*).
// 색은 모두 CSS 변수로 칠한다(.badge--t0 ~ .badge--t7이 --b-fill·--b-rim·--b-ink·--b-shine을 정한다).
// 5등급부터 반짝임, 7등급(다이아몬드)에는 빛살이 더해진다. 0등급(아직 없음)은 점선 윤곽.

import { BADGE_SHAPES, MAX_TIER, tierOf } from '../data/badges.js';
import { escapeHtml } from './dom.js';

// 바깥 모양 (viewBox 0 0 100 100)
function rosette() {
  const pts = [];
  for (let i = 0; i < 24; i += 1) {
    const r = i % 2 ? 41 : 47;
    const a = (Math.PI * 2 * i) / 24 - Math.PI / 2;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join(' L')} Z`;
}
const SHAPES = {
  shield: 'M50 4 L88 15 V47 C88 72 71 88 50 96 C29 88 12 72 12 47 V15 Z',
  hexagon: 'M50 4 L90 27 V73 L50 96 L10 73 V27 Z',
  rosette: rosette(),
  tile: 'M24 8 H76 Q92 8 92 24 V76 Q92 92 76 92 H24 Q8 92 8 76 V24 Q8 8 24 8 Z',
};
// 안쪽 띠(테두리 안 밝은 선)
const INNER = {
  shield: 'M50 12 L81 21 V47 C81 67 67 80 50 87 C33 80 19 67 19 47 V21 Z',
  hexagon: 'M50 12 L83 31 V69 L50 88 L17 69 V31 Z',
  rosette: 'M50 13 A37 37 0 1 1 49.9 13 Z',
  tile: 'M26 16 H74 Q84 16 84 26 V74 Q84 84 74 84 H26 Q16 84 16 74 V26 Q16 16 26 16 Z',
};
// 상징(흰 선)
const EMBLEMS = {
  arrow: `<text x="17" y="59" class="badge__glyph">p</text><path d="M38 51 H60" class="badge__line"/><path d="M54 44 L62 51 L54 58" class="badge__line"/><text x="68" y="59" class="badge__glyph">q</text>`,
  swap: `<path d="M30 42 C38 30 62 30 70 42" class="badge__line"/><path d="M64 34 L70 42 L61 44" class="badge__line"/><path d="M70 58 C62 70 38 70 30 58" class="badge__line"/><path d="M36 66 L30 58 L39 56" class="badge__line"/>`,
  bolt: '<path d="M56 22 L34 54 H49 L43 78 L67 44 H52 Z" class="badge__solid"/>',
  // 오른쪽으로 차례로 넘어지는 도미노 세 개(넓적한 패에 눈 두 개)
  dominoes: `<path d="M16 72 H82" class="badge__line"/>
    <g><rect x="20" y="40" width="12" height="29" rx="3" class="badge__solid"/><circle cx="26" cy="48" r="2.3" class="badge__pip"/><circle cx="26" cy="61" r="2.3" class="badge__pip"/></g>
    <g transform="rotate(16 37 69)"><rect x="37" y="40" width="12" height="29" rx="3" class="badge__solid"/><circle cx="43" cy="48" r="2.3" class="badge__pip"/><circle cx="43" cy="61" r="2.3" class="badge__pip"/></g>
    <g transform="rotate(40 53 69)"><rect x="53" y="40" width="12" height="29" rx="3" class="badge__solid"/><circle cx="59" cy="48" r="2.3" class="badge__pip"/><circle cx="59" cy="61" r="2.3" class="badge__pip"/></g>`,
};
const SPARKS = '<path d="M80 20 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z M18 74 l1.5 3.5 l3.5 1.5 l-3.5 1.5 l-1.5 3.5 l-1.5 -3.5 l-3.5 -1.5 l3.5 -1.5 Z" class="badge__spark"/>';
const RAYS = Array.from({ length: 12 }, (_, i) => {
  const a = (Math.PI * 2 * i) / 12;
  const x1 = 50 + 48 * Math.cos(a);
  const y1 = 50 + 48 * Math.sin(a);
  const x2 = 50 + 56 * Math.cos(a);
  const y2 = 50 + 56 * Math.sin(a);
  return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}" class="badge__ray"/>`;
}).join('');

/**
 * 배지 하나(SVG). 글로 읽는 사람을 위해 aria-label을 붙인다(장식으로 쓸 때는 decorative: true).
 * @param {string} methodId 증명법 id
 * @param {number} tier 0~7 (인증한 활동 단계 수)
 * @param {{ size?: 'xs'|'sm'|'md'|'lg', label?: string, decorative?: boolean }} options
 */
export function methodBadge(methodId, tier, { size = 'md', label = '', decorative = false } = {}) {
  const spec = BADGE_SHAPES[methodId] ?? BADGE_SHAPES.direct;
  const t = Math.max(0, Math.min(MAX_TIER, tier));
  const name = tierOf(t).name;
  const aria = decorative ? 'aria-hidden="true"' : `role="img" aria-label="${escapeHtml(label || `${spec.title} 배지, ${t ? `${t}등급 ${name}` : '아직 받지 않음'}`)}"`;
  return `<svg class="badge badge--${size} badge--t${t}${t === 0 ? ' is-empty' : ''}" viewBox="-8 -8 116 116" ${aria} focusable="false">
    ${t === MAX_TIER ? `<g class="badge__rays">${RAYS}</g>` : ''}
    <path d="${SHAPES[spec.shape]}" class="badge__body"/>
    <path d="${INNER[spec.shape]}" class="badge__inner"/>
    <g class="badge__emblem">${EMBLEMS[spec.emblem]}</g>
    ${t >= 5 ? SPARKS : ''}
  </svg>`;
}

/** 등급 일곱 칸(작은 원): 얻은 등급까지 그 등급 색으로 */
export function tierPips(tier, { label = true } = {}) {
  const pips = Array.from({ length: MAX_TIER }, (_, i) => `<span class="tier-pip badge--t${i + 1}${i < tier ? ' is-on' : ''}" aria-hidden="true"></span>`).join('');
  return `<span class="tier-pips">${pips}${label ? `<span class="visually-hidden">${MAX_TIER}등급 중 ${tier}등급</span>` : ''}</span>`;
}
