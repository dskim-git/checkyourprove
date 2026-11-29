// 연구 모드 AI 요청 기록(서버 aiLogs) 받아 오기 (로드맵 6-1, 내려받기용)
// - 서버 모드: firebase/teacherSync.js가 setAiLogBackend로 통로를 잇는다. sessions/{회차}/aiLogs는 서버만 쓰고 담당 교사·관리자가 읽는다.
// - 프로토타입·시연 모드: 통로가 없으면 null을 돌려주고, 내려받기는 학생 기록의 AI 답(모델·프롬프트 버전)으로 대신 만든다.
// 실시간이 아니라 내려받을 때마다 새로 받는다(기록이 많을 수 있어서).

let backend = null;

/** { fetch(sessionIds) → Promise<[{ sessionId, id, ...log }]> } */
export function setAiLogBackend(b) {
  backend = b;
}

export const hasServerAiLogs = () => Boolean(backend);

/** 회차들의 AI 요청 기록. 서버 통로가 없으면 null */
export async function fetchAiLogs(sessionIds) {
  if (!backend) return null;
  return backend.fetch(sessionIds);
}
