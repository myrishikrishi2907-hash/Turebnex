import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { SEED_MACHINES, SEED_PROJECTS } from '../config/seedData';
import type {
  AssistantMessage,
  MachineProfile,
  ProjectRecord,
  WorkspacePreferences,
} from '../types/workspace';

export interface RecoverySnapshot {
  id: string;
  projectId: string;
  projectName: string;
  projectCode: string;
  reason: 'autosave' | 'manual' | 'before-delete';
  savedAt: number;
  project: ProjectRecord;
}

interface TurebNexDB extends DBSchema {
  projects: {
    key: string;
    value: ProjectRecord;
    indexes: { 'by-updated': number };
  };
  settings: {
    key: string;
    value: unknown;
  };
  machines: {
    key: string;
    value: MachineProfile;
  };
  assistant: {
    key: string;
    value: AssistantMessage;
    indexes: { 'by-timestamp': number };
  };
  recovery: {
    key: string;
    value: RecoverySnapshot;
    indexes: { 'by-saved': number };
  };
}

const DB_NAME = 'turebnex-workspace-db';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<TurebNexDB>> | null = null;

function getDb(): Promise<IDBPDatabase<TurebNexDB>> {
  if (!dbPromise) {
    dbPromise = openDB<TurebNexDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('projects')) {
          const store = db.createObjectStore('projects', { keyPath: 'id' });
          store.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('machines')) {
          db.createObjectStore('machines', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('assistant')) {
          const store = db.createObjectStore('assistant', { keyPath: 'id' });
          store.createIndex('by-timestamp', 'timestamp');
        }
        if (!db.objectStoreNames.contains('recovery')) {
          const store = db.createObjectStore('recovery', { keyPath: 'id' });
          store.createIndex('by-saved', 'savedAt');
        }
      },
    });
  }
  return dbPromise;
}

export async function loadAllProjects(): Promise<ProjectRecord[]> {
  try {
    const db = await getDb();
    const existing = await db.getAllFromIndex('projects', 'by-updated');
    if (existing.length === 0) {
      const tx = db.transaction('projects', 'readwrite');
      for (const proj of SEED_PROJECTS) {
        await tx.store.put(proj);
      }
      await tx.done;
      return [...SEED_PROJECTS].sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return existing.reverse();
  } catch {
    return [...SEED_PROJECTS];
  }
}

export async function saveProjectRecord(project: ProjectRecord): Promise<void> {
  const db = await getDb();
  await db.put('projects', project);
}

export async function deleteProjectRecord(projectId: string): Promise<void> {
  const db = await getDb();
  await db.delete('projects', projectId);
}

export async function saveRecoverySnapshot(
  project: ProjectRecord,
  reason: RecoverySnapshot['reason'],
): Promise<RecoverySnapshot | null> {
  try {
    const db = await getDb();
    const snap: RecoverySnapshot = {
      id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectId: project.id,
      projectName: project.name,
      projectCode: project.code,
      reason,
      savedAt: Date.now(),
      project: structuredClone(project),
    };
    await db.put('recovery', snap);

    // Keep latest 18 snapshots to avoid unbounded growth
    const all = await db.getAllFromIndex('recovery', 'by-saved');
    if (all.length > 18) {
      const removeCount = all.length - 18;
      const tx = db.transaction('recovery', 'readwrite');
      for (let i = 0; i < removeCount; i++) {
        await tx.store.delete(all[i].id);
      }
      await tx.done;
    }
    return snap;
  } catch {
    return null;
  }
}

export async function loadRecoverySnapshots(): Promise<RecoverySnapshot[]> {
  try {
    const db = await getDb();
    const all = await db.getAllFromIndex('recovery', 'by-saved');
    return all.reverse();
  } catch {
    return [];
  }
}

export async function deleteRecoverySnapshot(id: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete('recovery', id);
  } catch {
    // Non-fatal
  }
}

export async function loadPreferences(): Promise<Partial<WorkspacePreferences> | null> {
  try {
    const db = await getDb();
    const value = await db.get('settings', 'preferences');
    return (value as Partial<WorkspacePreferences>) ?? null;
  } catch {
    return null;
  }
}

export async function savePreferences(prefs: WorkspacePreferences): Promise<void> {
  try {
    const db = await getDb();
    await db.put('settings', prefs, 'preferences');
  } catch {
    // Non-fatal in private browsing without IndexedDB.
  }
}

export async function loadMachines(): Promise<MachineProfile[]> {
  try {
    const db = await getDb();
    const existing = await db.getAll('machines');
    if (existing.length === 0) {
      const tx = db.transaction('machines', 'readwrite');
      for (const machine of SEED_MACHINES) {
        await tx.store.put(machine);
      }
      await tx.done;
      return [...SEED_MACHINES];
    }
    return existing;
  } catch {
    return [...SEED_MACHINES];
  }
}

export async function saveMachine(machine: MachineProfile): Promise<void> {
  const db = await getDb();
  await db.put('machines', machine);
}

export async function deleteMachine(machineId: string): Promise<void> {
  const db = await getDb();
  await db.delete('machines', machineId);
}

export async function loadAssistantMessages(): Promise<AssistantMessage[]> {
  try {
    const db = await getDb();
    const messages = await db.getAllFromIndex('assistant', 'by-timestamp');
    return messages;
  } catch {
    return [];
  }
}

export async function saveAssistantMessage(message: AssistantMessage): Promise<void> {
  try {
    const db = await getDb();
    await db.put('assistant', message);
  } catch {
    // Ignore persistence error.
  }
}

export async function clearAssistantMessages(): Promise<void> {
  try {
    const db = await getDb();
    await db.clear('assistant');
  } catch {
    // Ignore persistence error.
  }
}

export async function resetWorkspaceDatabase(): Promise<{
  projects: ProjectRecord[];
  machines: MachineProfile[];
}> {
  const db = await getDb();
  const ptx = db.transaction('projects', 'readwrite');
  await ptx.store.clear();
  for (const proj of SEED_PROJECTS) {
    await ptx.store.put(proj);
  }
  await ptx.done;

  const mtx = db.transaction('machines', 'readwrite');
  await mtx.store.clear();
  for (const machine of SEED_MACHINES) {
    await mtx.store.put(machine);
  }
  await mtx.done;

  return {
    projects: [...SEED_PROJECTS].sort((a, b) => b.updatedAt - a.updatedAt),
    machines: [...SEED_MACHINES],
  };
}

export async function exportDatabaseSnapshot(): Promise<string> {
  const db = await getDb();
  const [projects, machines, preferences] = await Promise.all([
    db.getAll('projects'),
    db.getAll('machines'),
    db.get('settings', 'preferences'),
  ]);
  return JSON.stringify(
    {
      application: 'TurebNex',
      version: 2,
      exportedAt: new Date().toISOString(),
      preferences,
      projects,
      machines,
    },
    null,
    2,
  );
}

export async function importDatabaseSnapshot(jsonString: string): Promise<{
  projectsImported: number;
  machinesImported: number;
  projects: ProjectRecord[];
  machines: MachineProfile[];
}> {
  const parsed = JSON.parse(jsonString) as {
    application?: string;
    projects?: unknown[];
    machines?: unknown[];
    preferences?: Partial<WorkspacePreferences>;
  };

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.projects)) {
    throw new Error('Invalid TurebNex backup file: missing projects array.');
  }

  const validProjects = parsed.projects.filter(
    (p): p is ProjectRecord =>
      Boolean(p) &&
      typeof p === 'object' &&
      typeof (p as ProjectRecord).id === 'string' &&
      typeof (p as ProjectRecord).name === 'string',
  );

  if (validProjects.length === 0) {
    throw new Error('Backup file contains no valid TurebNex project records.');
  }

  const db = await getDb();
  const ptx = db.transaction('projects', 'readwrite');
  for (const proj of validProjects) {
    await ptx.store.put({
      ...proj,
      cadObjects: proj.cadObjects ?? [],
      features: proj.features ?? [],
      updatedAt: proj.updatedAt || Date.now(),
    });
  }
  await ptx.done;

  let machinesImported = 0;
  if (Array.isArray(parsed.machines)) {
    const validMachines = parsed.machines.filter(
      (m): m is MachineProfile =>
        Boolean(m) &&
        typeof m === 'object' &&
        typeof (m as MachineProfile).id === 'string' &&
        typeof (m as MachineProfile).name === 'string',
    );
    if (validMachines.length > 0) {
      const mtx = db.transaction('machines', 'readwrite');
      for (const m of validMachines) {
        await mtx.store.put(m);
      }
      await mtx.done;
      machinesImported = validMachines.length;
    }
  }

  const [projects, machines] = await Promise.all([loadAllProjects(), loadMachines()]);
  return {
    projectsImported: validProjects.length,
    machinesImported,
    projects,
    machines,
  };
}
