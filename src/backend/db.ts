import { openDB, type DBSchema, type IDBPDatabase, type IDBPObjectStore } from 'idb';
import type { Archive, Category, DailyChallenge, SavedText, Word, WordChoice } from './models.ts';
import { FsrsScheduler } from './scheduler.ts';

interface FlashkortDB extends DBSchema {
  words: { key: [Category, number]; value: Word };
  settings: { key: string; value: Record<string, unknown> };
  archives: { key: string; value: Archive };
  texts: { key: string; value: SavedText };
  choices: { key: string; value: WordChoice; indexes: { updated: number } };
  dailyChallenges: { key: string; value: DailyChallenge };
}

export const stores = ['words', 'settings', 'archives', 'texts', 'choices', 'dailyChallenges'] as const;
export type StoreName = (typeof stores)[number];
type Mode = 'readonly' | 'readwrite';
export type Store<Name extends StoreName, Access extends Mode = 'readwrite'> =
  IDBPObjectStore<FlashkortDB, readonly StoreName[], Name, Access>;
export type Stores<Names extends StoreName = StoreName, Access extends Mode = 'readwrite'> =
  { [Name in Names]: Store<Name, Access> };

let connection: Promise<IDBPDatabase<FlashkortDB>> | undefined;
let pendingWrites = 0;

function database() {
  if (!globalThis.indexedDB) throw new Error('Enable IndexedDB in your browser to use Norsk Flashkort.');
  if (!connection) {
    connection = openDB<FlashkortDB>('norsk-flashkort', 3, {
      upgrade(db, oldVersion, _newVersion, tx) {
        if (oldVersion === 1) {
          const words = tx.objectStore('words');
          words.openCursor().then(function reset(cursor) {
            if (!cursor) return;
            cursor.update({ ...cursor.value, state: FsrsScheduler.emptyState() });
            cursor.continue().then(reset);
          });
          tx.objectStore('archives').clear();
        }
        if (oldVersion === 0) {
          db.createObjectStore('words', { keyPath: ['sheet', 'row'] });
          db.createObjectStore('settings');
          db.createObjectStore('archives', { keyPath: 'sheetName' });
          db.createObjectStore('texts', { keyPath: 'id' });
          db.createObjectStore('choices', { keyPath: 'choiceKey' })
            .createIndex('updated', 'updatedAtMs');
        }
        db.createObjectStore('dailyChallenges', { keyPath: 'day' });
      },
      blocking() {
        connection?.then(db => db.close());
        connection = undefined;
      },
      terminated() { connection = undefined; }
    }).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

// Only await database requests inside a transaction. Report success after commit.
async function transact<Name extends StoreName, Access extends Mode, Result>(
  names: readonly Name[], mode: Access, work: (stores: Stores<Name, Access>) => Result
): Promise<Awaited<Result>> {
  const db = await database();
  const tx = db.transaction(names, mode);
  // Each key is paired with the object store for that same name.
  const tables = Object.fromEntries(names.map(name => [name, tx.objectStore(name)])) as unknown as Stores<Name, Access>;
  try {
    const result = await work(tables);
    await tx.done;
    return result;
  } catch (error) {
    try { tx.abort(); } catch { /* already aborted */ }
    await tx.done.catch(() => {});
    throw error;
  }
}

export function read<Name extends StoreName, Result>(names: readonly Name[], work: (stores: Stores<Name, 'readonly'>) => Result) {
  return transact(names, 'readonly', work);
}
export const hasPendingWrites = () => pendingWrites > 0;
export async function write<Name extends StoreName, Result>(names: readonly Name[], work: (stores: Stores<Name>) => Result): Promise<Awaited<Result>> {
  pendingWrites++;
  try {
    return await transact(names, 'readwrite', work);
  } finally {
    pendingWrites--;
  }
}
