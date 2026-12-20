import { ExplainerStoryboardSchema, type ExplainerStoryboard } from "./sceneSchema";
import type { BeatAudioClip } from "./geminiTts";

export interface StoredVoiceClip {
  beatId: string;
  arrayBuffer: ArrayBuffer;
  durationSec: number;
  mimeType: string;
  provider: "gemini" | "mic";
}

export interface StudioProjectRecord {
  id: string;
  title: string;
  updatedAt: number;
  topic: string;
  audience: string;
  subject: string;
  gradeLevel: string;
  durationSec: number;
  lang: "ko" | "en" | "ja";
  aspect: "16:9" | "9:16";
  genMode: "structured" | "custom-code";
  selectedStyleId: string;
  showCaptions: boolean;
  storyboard: ExplainerStoryboard;
  customHtml: string;
  voiceClips: Record<string, StoredVoiceClip>;
}

const DB_NAME = "explainer_studio_db_v1";
const STORE_NAME = "projects";
const LAST_PROJECT_KEY = "explainer_studio_last_project_id";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

export function serializeVoiceClipsForStorage(
  clips: Record<string, BeatAudioClip>
): Record<string, StoredVoiceClip> {
  const out: Record<string, StoredVoiceClip> = {};
  for (const [id, c] of Object.entries(clips)) {
    out[id] = {
      beatId: c.beatId,
      arrayBuffer: c.arrayBuffer,
      durationSec: c.durationSec,
      mimeType: c.mimeType,
      provider: c.provider,
    };
  }
  return out;
}

export function hydrateVoiceClipsFromStorage(
  stored: Record<string, StoredVoiceClip> | undefined
): Record<string, BeatAudioClip> {
  const out: Record<string, BeatAudioClip> = {};
  if (!stored) return out;
  for (const [id, c] of Object.entries(stored)) {
    if (!c?.arrayBuffer) continue;
    const blob = new Blob([c.arrayBuffer], { type: c.mimeType || "audio/wav" });
    out[id] = {
      beatId: c.beatId,
      arrayBuffer: c.arrayBuffer,
      durationSec: c.durationSec,
      mimeType: c.mimeType || "audio/wav",
      provider: c.provider === "mic" ? "mic" : "gemini",
      blobUrl: URL.createObjectURL(blob),
    };
  }
  return out;
}

export async function saveProjectToDb(record: StudioProjectRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    try {
      localStorage.setItem(LAST_PROJECT_KEY, record.id);
    } catch {
      // ignore storage quota
    }
  } catch {
    // Graceful no-op in restricted browser contexts
  }
}

export async function listProjectsFromDb(): Promise<StudioProjectRecord[]> {
  try {
    const db = await openDb();
    const list = await new Promise<StudioProjectRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StudioProjectRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function loadProjectFromDb(id: string): Promise<StudioProjectRecord | null> {
  try {
    const db = await openDb();
    const rec = await new Promise<StudioProjectRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StudioProjectRecord) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rec;
  } catch {
    return null;
  }
}

export async function loadLastProjectFromDb(): Promise<StudioProjectRecord | null> {
  try {
    const lastId = localStorage.getItem(LAST_PROJECT_KEY);
    if (lastId) {
      const rec = await loadProjectFromDb(lastId);
      if (rec) return rec;
    }
  } catch {
    // ignore
  }
  const all = await listProjectsFromDb();
  return all[0] || null;
}

export async function deleteProjectFromDb(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export interface PortableProjectJson {
  version: 2;
  exportedAt: string;
  topic: string;
  audience: string;
  subject?: string;
  gradeLevel?: string;
  genMode: "structured" | "custom-code";
  selectedStyleId: string;
  storyboard: ExplainerStoryboard;
  customHtml?: string;
}

export function exportProjectToJsonString(proj: {
  topic: string;
  audience: string;
  subject?: string;
  gradeLevel?: string;
  genMode: "structured" | "custom-code";
  selectedStyleId: string;
  storyboard: ExplainerStoryboard;
  customHtml?: string;
}): string {
  const payload: PortableProjectJson = {
    version: 2,
    exportedAt: new Date().toISOString(),
    ...proj,
  };
  return JSON.stringify(payload, null, 2);
}

export function parsePortableProjectJson(rawText: string): PortableProjectJson {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const sb = ExplainerStoryboardSchema.parse(parsed.storyboard ?? parsed);
  return {
    version: 2,
    exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : new Date().toISOString(),
    topic: typeof parsed.topic === "string" ? parsed.topic : sb.title,
    audience: typeof parsed.audience === "string" ? parsed.audience : "학생 · 일반 학습자",
    subject: typeof parsed.subject === "string" ? parsed.subject : sb.education?.subject,
    gradeLevel: typeof parsed.gradeLevel === "string" ? parsed.gradeLevel : sb.education?.gradeLevel,
    genMode: parsed.genMode === "custom-code" ? "custom-code" : "structured",
    selectedStyleId: typeof parsed.selectedStyleId === "string" ? parsed.selectedStyleId : sb.styleId,
    storyboard: sb,
    customHtml: typeof parsed.customHtml === "string" ? parsed.customHtml : "",
  };
}
