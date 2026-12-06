// 수기 연구 동기화 (firebase 모드, 관리자만). dataSync.js가 관리자일 때 통로만 잇고, 자료는 수기 화면을 열 때 받는다.
//   paperItems/{id}    판독 초안(올리는 도구만 쓰고 관리자가 읽음)
//   paperReviews/{id}  고친 값과 채점(관리자가 읽고 씀)
//   paperChats/{P01}   MIZOU 대화(이름을 지움. 올리는 도구만 쓰고 관리자가 읽음)
//   paperRatings/{P01-w1-1_r2}, paperChatReviews/{P01}, paperDesign/{id}: 블라인드 채점, 대화 확인, 설계 근거(관리자가 읽고 씀)
//   paperInterviews/{P01}  면담 후보 선정과 기록(관리자가 읽고 씀)
//   paperOpen/{1-note}     서술 답 묶음(관리자가 읽고 씀, 2026-12-02)
//   paperRecordings/{id}   면담 녹음 정보(서버 함수만 쓰고 관리자가 읽음). 파일은 서버 함수로만 주고받는다
//   paperSurveys/{P01}     학생별 사전·사후 설문 응답(올리는 도구만 쓰고 관리자가 읽음)
//   paperStats/{name}  설문 통계(올리는 도구만 쓰고 관리자가 읽음)
//   paperRoster/{P01}  학번·이름 대응표(2026-12-06 사용자 결정, 올리는 도구만 쓰고 관리자가 읽음). 면담 화면에서만 보여 준다
//   손글씨 이미지: Storage paper/{id}.jpg. 보안 규칙으로 모두 막고, 서버 함수 api/paper.js가 관리자에게만 준다.

import { collection, doc, getDocs, onSnapshot, setDoc } from 'firebase/firestore';
import { applyRemotePaper, setPaperBackend } from '../state/paperStore.js';

const TABLES = { reviews: 'paperReviews', ratings: 'paperRatings', chatReviews: 'paperChatReviews', design: 'paperDesign', interviews: 'paperInterviews', recordings: 'paperRecordings', open: 'paperOpen' };
let unsubs = [];
const stopReviews = () => {
  unsubs.forEach((f) => f());
  unsubs = [];
};

/** 관리자가 쓰는 표를 모두 구독하고 첫 값까지 기다린다(빈 값으로 서버의 채점을 덮지 않게) */
const listenReviews = (db) => {
  stopReviews();
  return Promise.all(Object.entries(TABLES).map(([table, name]) => new Promise((resolve, reject) => {
    unsubs.push(onSnapshot(collection(db, name), (snap) => {
      applyRemotePaper(table, snap.docs.map((d) => ({ ...d.data(), id: d.id })));
      resolve();
    }, (error) => {
      console.warn('[firestore] 수기 연구', name, error?.code);
      reject(error);
    }));
  })));
};

export function startPaperSync({ db, uid, api }) {
  stopPaperSync();
  setPaperBackend({
    load: async () => {
      try {
        // 대응표는 받지 못해도(규칙 게시 전 등) 다른 수기 자료는 그대로 연다
        const roster = getDocs(collection(db, 'paperRoster')).then((s) => s.docs.map((d) => ({ ...d.data(), id: d.id })), (error) => { console.warn('[firestore] 수기 연구 paperRoster', error?.code); return []; });
        const [items, stats, chats, surveys, names] = await Promise.all([getDocs(collection(db, 'paperItems')), getDocs(collection(db, 'paperStats')), getDocs(collection(db, 'paperChats')), getDocs(collection(db, 'paperSurveys')), roster, listenReviews(db)]);
        if (items.empty) throw new Error(items.metadata.fromCache ? '자료를 받지 못했어요. 인터넷 연결을 확인해 주세요.' : '아직 올린 수기 자료가 없어요.');
        return {
          items: items.docs.map((d) => ({ ...d.data(), id: d.id })),
          chats: chats.docs.map((d) => ({ ...d.data(), id: d.id })),
          surveys: surveys.docs.map((d) => ({ ...d.data(), id: d.id })),
          roster: names,
          stats: Object.fromEntries(stats.docs.map((d) => [d.id, d.data()])),
        };
      } catch (error) {
        stopReviews();
        throw error?.code === 'permission-denied' ? new Error('관리자만 볼 수 있어요.') : error;
      }
    },
    save: (table, id, fields) => {
      const data = { ...JSON.parse(JSON.stringify(fields)), updatedAt: new Date().toISOString(), by: uid };
      return setDoc(doc(db, TABLES[table], id), data, { mergeFields: Object.keys(data) });
    },
    recordingApi: (action, payload) => api('/api/paper', action, payload),
    image: async (id) => {
      const r = await api('/api/paper', 'image', { id });
      return { main: `data:image/jpeg;base64,${r.main}`, mark: `data:image/jpeg;base64,${r.mark}` };
    },
    blindImage: async (id) => `data:image/jpeg;base64,${(await api('/api/paper', 'blind', { id })).blind}`,
  });
}

export function stopPaperSync() {
  stopReviews();
  setPaperBackend(null);
}
