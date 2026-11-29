// 증명법 배지 (2026-11-29 사용자 요청: 증명법마다 다른 배지, 단계별로 색이 달라지는 게이미피케이션)
// 참고한 사례: Khan Academy(흔한 것 → 드문 것의 다섯 등급), Duolingo(같은 업적 배지가 레벨마다 색·모양이 바뀜),
// 배지 설계 연구(작은 단계마다 배지를 따로 주기보다 배지 하나에 등급을 두는 편이 깔끔하고, 너무 흔하면 가치가 떨어짐).
// → 증명법마다 배지 하나, 일곱 활동 단계의 인증 수가 곧 배지 등급(0~7). 등급마다 재질 색이 바뀐다.

export const BADGE_TIERS = [
  { n: 0, id: 'none', name: '아직 없음', note: '첫 활동 단계를 인증하면 브론즈 배지가 생겨요.' },
  { n: 1, id: 'bronze', name: '브론즈', note: '첫걸음' },
  { n: 2, id: 'silver', name: '실버', note: '익숙해지는 중' },
  { n: 3, id: 'gold', name: '골드', note: '증명의 흐름을 읽어요' },
  { n: 4, id: 'emerald', name: '에메랄드', note: '빠진 단계를 채워요' },
  { n: 5, id: 'sapphire', name: '사파이어', note: '한 단계씩 스스로 써요' },
  { n: 6, id: 'amethyst', name: '자수정', note: 'AI 코치와 증명을 완성해요' },
  { n: 7, id: 'diamond', name: '다이아몬드', note: '혼자서 증명해요' },
];

export const MAX_TIER = BADGE_TIERS.length - 1;

/** 등급 이름 + 로/으로 (받침이 없거나 ㄹ이면 '로') */
export function toTier(name) {
  const code = String(name).charCodeAt(String(name).length - 1) - 0xac00;
  const jong = code >= 0 && code < 11172 ? code % 28 : 0;
  return `${name}${jong === 0 || jong === 8 ? '로' : '으로'}`;
}
export const tierOf = (certifiedCount) => BADGE_TIERS[Math.max(0, Math.min(MAX_TIER, certifiedCount))];

// 증명법마다 배지 모양과 상징(ui/badges.js가 그린다)
export const BADGE_SHAPES = {
  direct: { shape: 'shield', emblem: 'arrow', title: '곧은 화살 방패', meaning: '가정에서 결론으로 곧게 나아가요' },
  contrapositive: { shape: 'hexagon', emblem: 'swap', title: '뒤바꿈 육각', meaning: '결론의 부정에서 가정의 부정으로' },
  contradiction: { shape: 'rosette', emblem: 'bolt', title: '번개 원판', meaning: '모순을 찾아내요' },
  induction: { shape: 'tile', emblem: 'dominoes', title: '도미노 타일', meaning: '하나가 넘어지면 다음도 넘어져요' },
};
