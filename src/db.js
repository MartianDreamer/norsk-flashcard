import { openDB } from 'idb';
import { FsrsScheduler } from './scheduler.js';

export const stores = ['words', 'settings', 'archives', 'texts', 'choices'];
let connection;

function database() {
  if (!globalThis.indexedDB) throw new Error('Enable IndexedDB in your browser to use Norsk Flashkort.');
  if (!connection) {
    connection = openDB('norsk-flashkort', 2, {
      upgrade(db, oldVersion, _newVersion, tx) {
        if (oldVersion === 1) {
          const words = tx.objectStore('words');
          words.openCursor().then(function reset(cursor) {
            if (!cursor) return;
            cursor.update({ ...cursor.value, state: FsrsScheduler.emptyState() });
            cursor.continue().then(reset);
          });
          tx.objectStore('archives').clear();
          return;
        }
        // Keep the original category and row IDs so saved reading choices stay valid.
        db.createObjectStore('words', { keyPath: ['sheet', 'row'] });
        db.createObjectStore('settings');
        db.createObjectStore('archives', { keyPath: 'sheetName' });
        db.createObjectStore('texts', { keyPath: 'id' });
        db.createObjectStore('choices', { keyPath: 'choiceKey' })
          .createIndex('updated', 'updatedAtMs');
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
export async function transact(names, mode, work) {
  const db = await database();
  const tx = db.transaction(names, mode);
  const tables = Object.fromEntries(names.map(name => [name, tx.objectStore(name)]));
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

export const read = (names, work) => transact(names, 'readonly', work);
export const write = (names, work) => transact(names, 'readwrite', work);
