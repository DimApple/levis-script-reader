import { createSampleScripts } from '../data/sampleScripts';
import type {
  RehearsalPrefs,
  ScriptDocument,
  ScriptWorkspaceState,
  TtsEnginePreference,
} from '../types/script';

const DB_NAME = 'levis-script-reader-db';
const DB_VERSION = 1;
const STORE_SCRIPTS = 'scripts';
const STORE_WORKSPACES = 'workspaces';

const ACTIVE_SCRIPT_KEY = 'levis-script-reader:active-script-id';
const THEME_KEY = 'levis-script-reader:theme';
const SEEDED_KEY = 'levis-script-reader:seeded-v1';
const TTS_ENGINE_KEY = 'levis-script-reader:tts-engine';

export const DEFAULT_REHEARSAL_PREFS: RehearsalPrefs = {
  pauseForMyLines: true,
  readActionLines: false,
  readParentheticals: false,
  readSceneHeadings: false,
  globalRate: 1.0,
  autoAdvanceDelaySec: 0,
};

export function createDefaultWorkspace(
  script: ScriptDocument,
  preferredCharacter?: string | null
): ScriptWorkspaceState {
  const defaultChar =
    preferredCharacter !== undefined
      ? preferredCharacter
      : script.id === 'sample-late-call' &&
          script.characters.some((c) => c.name === 'LEVI')
        ? 'LEVI'
        : script.id === 'sample-rooftop-sides' &&
            script.characters.some((c) => c.name === 'LEVI')
          ? 'LEVI'
          : null;

  return {
    scriptId: script.id,
    selectedCharacter: defaultChar,
    hideMode: 'off',
    voiceConfigs: {},
    prefs: { ...DEFAULT_REHEARSAL_PREFS },
    bookmarks: [],
    notes: [],
  };
}

// Memory fallback if IndexedDB is blocked in a restricted environment
const memoryScripts = new Map<string, ScriptDocument>();
const memoryWorkspaces = new Map<string, ScriptWorkspaceState>();

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_SCRIPTS)) {
          db.createObjectStore(STORE_SCRIPTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_WORKSPACES)) {
          db.createObjectStore(STORE_WORKSPACES, { keyPath: 'scriptId' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function getAllFromStore<T>(
  db: IDBDatabase,
  storeName: string
): Promise<T[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function putInStore<T>(
  db: IDBDatabase,
  storeName: string,
  value: T
): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteFromStore(
  db: IDBDatabase,
  storeName: string,
  key: string
): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export interface AppSnapshot {
  scripts: ScriptDocument[];
  workspaces: Record<string, ScriptWorkspaceState>;
  activeScriptId: string;
}

export async function loadAppSnapshot(): Promise<AppSnapshot> {
  const db = await openDatabase();
  let scripts: ScriptDocument[] = [];
  let workspaceList: ScriptWorkspaceState[] = [];

  if (db) {
    scripts = await getAllFromStore<ScriptDocument>(db, STORE_SCRIPTS);
    workspaceList = await getAllFromStore<ScriptWorkspaceState>(
      db,
      STORE_WORKSPACES
    );
  } else {
    scripts = Array.from(memoryScripts.values());
    workspaceList = Array.from(memoryWorkspaces.values());
  }

  let hasSeeded = false;
  try {
    hasSeeded = localStorage.getItem(SEEDED_KEY) === '1';
  } catch {
    hasSeeded = false;
  }

  if (scripts.length === 0 && !hasSeeded) {
    const samples = createSampleScripts();
    scripts = samples;
    for (const sample of samples) {
      const ws = createDefaultWorkspace(sample);
      workspaceList.push(ws);
      if (db) {
        await putInStore(db, STORE_SCRIPTS, sample);
        await putInStore(db, STORE_WORKSPACES, ws);
      } else {
        memoryScripts.set(sample.id, sample);
        memoryWorkspaces.set(ws.scriptId, ws);
      }
    }
    try {
      localStorage.setItem(SEEDED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  } else if (scripts.length === 0) {
    // If user deleted every script, re-seed samples gently so reader isn't stuck empty
    const samples = createSampleScripts();
    scripts = [samples[0]];
    const ws = createDefaultWorkspace(samples[0]);
    workspaceList.push(ws);
    if (db) {
      await putInStore(db, STORE_SCRIPTS, samples[0]);
      await putInStore(db, STORE_WORKSPACES, ws);
    } else {
      memoryScripts.set(samples[0].id, samples[0]);
      memoryWorkspaces.set(ws.scriptId, ws);
    }
  }

  db?.close();

  scripts.sort((a, b) => b.importedAt - a.importedAt);

  const workspaces: Record<string, ScriptWorkspaceState> = {};
  for (const ws of workspaceList) {
    workspaces[ws.scriptId] = {
      ...ws,
      prefs: { ...DEFAULT_REHEARSAL_PREFS, ...ws.prefs },
      bookmarks: ws.bookmarks ?? [],
      notes: ws.notes ?? [],
      voiceConfigs: ws.voiceConfigs ?? {},
    };
  }

  for (const script of scripts) {
    if (!workspaces[script.id]) {
      workspaces[script.id] = createDefaultWorkspace(script);
    }
  }

  let savedActiveId: string | null = null;
  try {
    savedActiveId = localStorage.getItem(ACTIVE_SCRIPT_KEY);
  } catch {
    savedActiveId = null;
  }

  const activeScriptId =
    savedActiveId && scripts.some((s) => s.id === savedActiveId)
      ? savedActiveId
      : scripts[0].id;

  return { scripts, workspaces, activeScriptId };
}

export async function saveScript(doc: ScriptDocument): Promise<void> {
  memoryScripts.set(doc.id, doc);
  const db = await openDatabase();
  if (db) {
    await putInStore(db, STORE_SCRIPTS, doc);
    db.close();
  }
}

export async function saveWorkspace(ws: ScriptWorkspaceState): Promise<void> {
  memoryWorkspaces.set(ws.scriptId, ws);
  const db = await openDatabase();
  if (db) {
    await putInStore(db, STORE_WORKSPACES, ws);
    db.close();
  }
}

export async function deleteScriptAndWorkspace(scriptId: string): Promise<void> {
  memoryScripts.delete(scriptId);
  memoryWorkspaces.delete(scriptId);
  const db = await openDatabase();
  if (db) {
    await deleteFromStore(db, STORE_SCRIPTS, scriptId);
    await deleteFromStore(db, STORE_WORKSPACES, scriptId);
    db.close();
  }
}

export function setSavedActiveScriptId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_SCRIPT_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

export function getSavedTheme(): 'light' | 'dark' {
  try {
    const val = localStorage.getItem(THEME_KEY);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setSavedTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

export function getSavedTtsEnginePreference(): TtsEnginePreference {
  try {
    const val = localStorage.getItem(TTS_ENGINE_KEY);
    if (val === 'browser' || val === 'kokoro' || val === 'auto') {
      return val;
    }
    return 'auto';
  } catch {
    return 'auto';
  }
}

export function setSavedTtsEnginePreference(pref: TtsEnginePreference): void {
  try {
    localStorage.setItem(TTS_ENGINE_KEY, pref);
  } catch {
    // Ignore storage errors
  }
}
