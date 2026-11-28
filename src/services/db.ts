import { DB_NAME, DB_VERSION } from "../engine/config";
import type {
  ArchitectDraft,
  AssetBlobRecord,
  SaveProgress,
  TranscriptMessage,
  WorldDefinition,
} from "../engine/types";

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("worlds")) {
        db.createObjectStore("worlds", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("saves")) {
        const saves = db.createObjectStore("saves", { keyPath: "id" });
        saves.createIndex("updatedAt", "updatedAt");
      }
      if (!db.objectStoreNames.contains("messages")) {
        const messages = db.createObjectStore("messages", { keyPath: "id" });
        messages.createIndex("saveId_createdAt", ["saveId", "createdAt"]);
      }
      if (!db.objectStoreNames.contains("assets")) {
        db.createObjectStore("assets", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("architectDrafts")) {
        db.createObjectStore("architectDrafts", { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error("Could not open IndexedDB."));
    request.onblocked = () =>
      reject(new Error("The database is blocked by another open tab."));
  });
  return dbPromise;
}

export async function getWorld(id: string): Promise<WorldDefinition | null> {
  const db = await openDB();
  const tx = db.transaction("worlds", "readonly");
  const req = tx.objectStore("worlds").get(id);
  return reqPromise<WorldDefinition | null>(req, null);
}

export async function listWorlds(): Promise<WorldDefinition[]> {
  const db = await openDB();
  const tx = db.transaction("worlds", "readonly");
  const req = tx.objectStore("worlds").getAll();
  const rows = await reqPromise<WorldDefinition[]>(req, []);
  return Array.isArray(rows) ? rows : [];
}

export async function putWorld(world: WorldDefinition): Promise<void> {
  const db = await openDB();
  const tx = db.transaction("worlds", "readwrite");
  tx.objectStore("worlds").put(world);
  await txDone(tx);
}

export async function listSaves(): Promise<SaveProgress[]> {
  const db = await openDB();
  const tx = db.transaction("saves", "readonly");
  const req = tx.objectStore("saves").getAll();
  const rows = await reqPromise<SaveProgress[]>(req, []);
  const arr = Array.isArray(rows) ? rows : [];
  arr.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return arr;
}

export async function putSave(save: SaveProgress): Promise<void> {
  const db = await openDB();
  const tx = db.transaction("saves", "readwrite");
  tx.objectStore("saves").put(save);
  await txDone(tx);
}

export async function deleteSave(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(["saves", "messages"], "readwrite");
  tx.objectStore("saves").delete(id);
  const index = tx.objectStore("messages").index("saveId_createdAt");
  const range = IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
  const cursorReq = index.openCursor(range);
  cursorReq.onsuccess = () => {
    const row = cursorReq.result;
    if (row) {
      row.delete();
      row.continue();
    }
  };
  await txDone(tx);
}

export async function renameSaveAtomic(
  saveId: string,
  nextName: string,
): Promise<SaveProgress | null> {
  const db = await openDB();
  const tx = db.transaction("saves", "readwrite");
  const store = tx.objectStore("saves");
  let result: SaveProgress | null = null;
  const getReq = store.get(saveId);
  getReq.onsuccess = () => {
    const existing = getReq.result as SaveProgress | undefined;
    if (!existing) return;
    const updated: SaveProgress = {
      ...existing,
      name: nextName.trim().slice(0, 80) || existing.name,
      updatedAt: Date.now(),
    };
    result = updated;
    store.put(updated);
  };
  await txDone(tx);
  return result;
}

export async function listMessages(saveId: string): Promise<TranscriptMessage[]> {
  const db = await openDB();
  const tx = db.transaction("messages", "readonly");
  const index = tx.objectStore("messages").index("saveId_createdAt");
  const range = IDBKeyRange.bound([saveId, 0], [saveId, Number.MAX_SAFE_INTEGER]);
  const req = index.getAll(range);
  const rows = await reqPromise<TranscriptMessage[]>(req, []);
  return Array.isArray(rows) ? rows : [];
}

export async function putMessage(message: TranscriptMessage): Promise<void> {
  const db = await openDB();
  const tx = db.transaction("messages", "readwrite");
  tx.objectStore("messages").put(message);
  await txDone(tx);
}

export async function deleteMessage(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction("messages", "readwrite");
  tx.objectStore("messages").delete(id);
  await txDone(tx);
}

export async function deleteMessagesFrom(
  saveId: string,
  createdAt: number,
): Promise<void> {
  const db = await openDB();
  const tx = db.transaction("messages", "readwrite");
  const index = tx.objectStore("messages").index("saveId_createdAt");
  const range = IDBKeyRange.bound(
    [saveId, createdAt],
    [saveId, Number.MAX_SAFE_INTEGER],
  );
  const cursorReq = index.openCursor(range);
  cursorReq.onsuccess = () => {
    const row = cursorReq.result;
    if (row) {
      row.delete();
      row.continue();
    }
  };
  await txDone(tx);
}

export async function clearMessages(saveId: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction("messages", "readwrite");
  const index = tx.objectStore("messages").index("saveId_createdAt");
  const range = IDBKeyRange.bound([saveId, 0], [saveId, Number.MAX_SAFE_INTEGER]);
  const cursorReq = index.openCursor(range);
  cursorReq.onsuccess = () => {
    const row = cursorReq.result;
    if (row) {
      row.delete();
      row.continue();
    }
  };
  await txDone(tx);
}

// Atomic import/save commit: writes world (if provided), save, and all transcript messages
// in a single IndexedDB readwrite transaction so partial writes cannot corrupt live state.
export async function commitSaveBundleAtomic({
  world,
  save,
  messages,
}: {
  world?: WorldDefinition | null;
  save: SaveProgress;
  messages: TranscriptMessage[];
}): Promise<void> {
  const db = await openDB();
  const stores = world ? ["worlds", "saves", "messages"] : ["saves", "messages"];
  const tx = db.transaction(stores, "readwrite");
  if (world) {
    tx.objectStore("worlds").put(world);
  }
  tx.objectStore("saves").put(save);
  const msgStore = tx.objectStore("messages");
  for (const msg of messages) {
    msgStore.put(msg);
  }
  await txDone(tx);
}

export async function putAsset(asset: AssetBlobRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction("assets", "readwrite");
  tx.objectStore("assets").put(asset);
  await txDone(tx);
}

export async function getAsset(id: string): Promise<AssetBlobRecord | null> {
  const db = await openDB();
  const tx = db.transaction("assets", "readonly");
  const req = tx.objectStore("assets").get(id);
  return reqPromise<AssetBlobRecord | null>(req, null);
}

export async function getArchitectDraft(
  id = "architect-draft-current",
): Promise<ArchitectDraft | null> {
  const db = await openDB();
  const tx = db.transaction("architectDrafts", "readonly");
  const req = tx.objectStore("architectDrafts").get(id);
  return reqPromise<ArchitectDraft | null>(req, null);
}

export async function putArchitectDraft(draft: ArchitectDraft): Promise<void> {
  const db = await openDB();
  const tx = db.transaction("architectDrafts", "readwrite");
  tx.objectStore("architectDrafts").put(draft);
  await txDone(tx);
}

export async function clearAllData(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(
    ["worlds", "saves", "messages", "assets", "architectDrafts"],
    "readwrite",
  );
  tx.objectStore("worlds").clear();
  tx.objectStore("saves").clear();
  tx.objectStore("messages").clear();
  tx.objectStore("assets").clear();
  tx.objectStore("architectDrafts").clear();
  await txDone(tx);
}

export async function requestPersistentStorage(): Promise<{
  persisted: boolean | null;
  usageBytes: number | null;
  quotaBytes: number | null;
}> {
  let persisted: boolean | null = null;
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;

  try {
    if (navigator.storage?.persisted) {
      const already = await navigator.storage.persisted();
      persisted = already;
      if (!already && navigator.storage.persist) {
        persisted = await navigator.storage.persist();
      }
    }
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = typeof est.usage === "number" ? est.usage : null;
      quotaBytes = typeof est.quota === "number" ? est.quota : null;
    }
  } catch {
    // Storage APIs can reject in restricted contexts
  }

  return { persisted, usageBytes, quotaBytes };
}

function reqPromise<T>(req: IDBRequest, fallback: T): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve((req.result as T) ?? fallback);
    req.onerror = () => reject(req.error || new Error("Database read failed."));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Database transaction failed."));
    tx.onabort = () => reject(tx.error || new Error("Database transaction aborted."));
  });
}
