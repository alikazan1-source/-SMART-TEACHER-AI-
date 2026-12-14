/**
 * IndexedDB persistence for Educational Reel scene WAV voiceovers and scene background images.
 * Keeps large binary audio/image assets out of Firestore documents (preserving the 1MB doc cap)
 * while surviving page reloads seamlessly. Uploaded teacher images are stored verbatim.
 */

const REEL_MEDIA_DB_NAME = 'smart_teacher_reel_media_v1';
const REEL_MEDIA_DB_VERSION = 1;
const STORE_SCENE_AUDIO = 'scene_audio';
const STORE_SCENE_IMAGES = 'scene_images';

export interface CachedReelAudioEntry {
  audioBase64: string;
  mimeType: string;
  durationSec?: number;
}

export interface CachedReelImageEntry {
  dataUrl: string;
  source: 'uploaded' | 'ai';
  savedAt: string;
}

function openReelMediaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(REEL_MEDIA_DB_NAME, REEL_MEDIA_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SCENE_AUDIO)) {
          db.createObjectStore(STORE_SCENE_AUDIO, { keyPath: 'projectId' });
        }
        if (!db.objectStoreNames.contains(STORE_SCENE_IMAGES)) {
          db.createObjectStore(STORE_SCENE_IMAGES, { keyPath: 'projectId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveReelAudioMapToIdb(
  projectId: string,
  audioMap: Record<string, CachedReelAudioEntry>
): Promise<void> {
  if (!projectId) return;
  const db = await openReelMediaDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SCENE_AUDIO, 'readwrite');
      tx.objectStore(STORE_SCENE_AUDIO).put({
        projectId,
        audioMap,
        updatedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadReelAudioMapFromIdb(
  projectId: string
): Promise<Record<string, CachedReelAudioEntry>> {
  if (!projectId) return {};
  const db = await openReelMediaDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SCENE_AUDIO, 'readonly');
      const req = tx.objectStore(STORE_SCENE_AUDIO).get(projectId);
      req.onsuccess = () => {
        const rec = req.result as { audioMap?: Record<string, CachedReelAudioEntry> } | undefined;
        resolve(rec?.audioMap && typeof rec.audioMap === 'object' ? rec.audioMap : {});
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

export async function saveReelImagesMapToIdb(
  projectId: string,
  imagesMap: Record<string, CachedReelImageEntry>
): Promise<void> {
  if (!projectId) return;
  const db = await openReelMediaDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SCENE_IMAGES, 'readwrite');
      tx.objectStore(STORE_SCENE_IMAGES).put({
        projectId,
        imagesMap,
        updatedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadReelImagesMapFromIdb(
  projectId: string
): Promise<Record<string, CachedReelImageEntry>> {
  if (!projectId) return {};
  const db = await openReelMediaDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SCENE_IMAGES, 'readonly');
      const req = tx.objectStore(STORE_SCENE_IMAGES).get(projectId);
      req.onsuccess = () => {
        const rec = req.result as { imagesMap?: Record<string, CachedReelImageEntry> } | undefined;
        resolve(rec?.imagesMap && typeof rec.imagesMap === 'object' ? rec.imagesMap : {});
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}
