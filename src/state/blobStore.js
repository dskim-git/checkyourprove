// 큰 파일(면담 녹음)을 이 기기에 두는 저장소: IndexedDB. 쓸 수 없거나 저장 공간이 부족하면 이 탭의 메모리에만 둔다(새로 고치면 사라짐).

const STORE = 'recordings';

export function createBlobStore(name) {
  const memory = new Map();
  let dbPromise = null;
  let usingMemory = false;

  function openDb() {
    dbPromise ??= new Promise((resolve) => {
      const giveUp = () => {
        usingMemory = true;
        resolve(null);
      };
      try {
        if (typeof indexedDB === 'undefined') throw new Error('no indexedDB');
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = giveUp;
      } catch {
        giveUp();
      }
    });
    return dbPromise;
  }

  async function run(mode, fn) {
    const db = await openDb();
    if (!db) return undefined;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  return {
    /** 메모리에만 두는 중인가 */
    inMemory: async () => {
      await openDb();
      return usingMemory;
    },
    all: async () => [...((await run('readonly', (s) => s.getAll())) ?? []), ...memory.values()],
    async put(rec) {
      try {
        if (await openDb()) {
          await run('readwrite', (s) => s.put(rec));
          return;
        }
      } catch (error) {
        console.warn('이 기기에 녹음을 저장하지 못해 탭의 메모리에 둠', error?.name ?? error);
      }
      usingMemory = true;
      memory.set(rec.id, rec);
    },
    async remove(id) {
      memory.delete(id);
      await run('readwrite', (s) => s.delete(id));
    },
    async clear() {
      memory.clear();
      await run('readwrite', (s) => s.clear());
    },
  };
}
