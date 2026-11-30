// 수기 연구 동기화 (firebase 모드, 관리자만). dataSync.js가 관리자일 때 통로만 잇고, 자료는 수기 화면을 열 때 받는다.
//   paperItems/{id}    판독 초안(올리는 도구만 쓰고 관리자가 읽음)
//   paperReviews/{id}  고친 값과 채점(관리자가 읽고 씀)
//   paperStats/{name}  설문 통계(올리는 도구만 쓰고 관리자가 읽음)
//   손글씨 이미지: Storage paper/{id}.jpg. 보안 규칙으로 모두 막고, 서버 함수 api/paper.js가 관리자에게만 준다.

import { collection, doc, getDocs, onSnapshot, setDoc } from 'firebase/firestore';
import { applyRemotePaperReviews, setPaperBackend } from '../state/paperStore.js';

let unsub = null;
const stopReviews = () => {
  unsub?.();
  unsub = null;
};

/** 채점 기록을 구독하고 첫 값까지 기다린다(빈 값으로 서버의 채점을 덮지 않게) */
const listenReviews = (db) => new Promise((resolve, reject) => {
  stopReviews();
  unsub = onSnapshot(collection(db, 'paperReviews'), (snap) => {
    applyRemotePaperReviews(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    resolve();
  }, (error) => {
    console.warn('[firestore] 수기 채점', error?.code);
    reject(error);
  });
});

export function startPaperSync({ db, uid, api }) {
  stopPaperSync();
  setPaperBackend({
    load: async () => {
      try {
        const [items, stats] = await Promise.all([getDocs(collection(db, 'paperItems')), getDocs(collection(db, 'paperStats')), listenReviews(db)]);
        if (items.empty) throw new Error(items.metadata.fromCache ? '자료를 받지 못했어요. 인터넷 연결을 확인해 주세요.' : '아직 올린 수기 자료가 없어요.');
        return {
          items: items.docs.map((d) => ({ ...d.data(), id: d.id })),
          stats: Object.fromEntries(stats.docs.map((d) => [d.id, d.data()])),
        };
      } catch (error) {
        stopReviews();
        throw error?.code === 'permission-denied' ? new Error('관리자만 볼 수 있어요.') : error;
      }
    },
    save: (id, fields) => {
      const data = { ...JSON.parse(JSON.stringify(fields)), updatedAt: new Date().toISOString(), by: uid };
      return setDoc(doc(db, 'paperReviews', id), data, { mergeFields: Object.keys(data) });
    },
    image: async (id) => {
      const r = await api('/api/paper', 'image', { id });
      return { main: `data:image/jpeg;base64,${r.main}`, mark: `data:image/jpeg;base64,${r.mark}` };
    },
  });
}

export function stopPaperSync() {
  stopReviews();
  setPaperBackend(null);
}
