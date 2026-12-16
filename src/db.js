import { openDB } from 'idb';

export const stores = ['words', 'settings', 'archives', 'texts', 'choices'];
let connection;

function database() {
  if (!globalThis.indexedDB) throw new Error('Enable IndexedDB in your browser to use Norsk Flashkort.');
  if (!connection) {
    connection = openDB('norsk-flashkort', 1, {
      upgrade(db) {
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
