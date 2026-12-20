import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { exportData, restoreData } from '../src/backend/backup.ts';
import { write } from '../src/backend/db.ts';
import { getDriveSyncState, syncDrive } from '../src/backend/drive-sync.ts';
import { saveReadingPosition } from '../src/backend/reading.ts';

const empty = {
  format: 'norsk-flashkort', version: 1, words: [], settings: {}, archives: [],
  texts: [], choices: [], dailyChallenges: []
};

function mockDrive(t) {
  const revisions = [];
  const drive = { revisions, account: 'test-account', rejectUpload: false, downloads: 0 };
  const sessions = new Map();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    if (url.pathname === '/drive/v3/about') return Response.json({ user: { permissionId: drive.account } });
    if (url.pathname === '/drive/v3/files') {
      assert.equal(url.searchParams.get('spaces'), 'appDataFolder');
      const offset = Number(url.searchParams.get('pageToken'));
      // Use one revision per page to verify that conflicts include every head.
      return Response.json({ files: revisions.slice(offset, offset + 1).map(({ file }) => file),
        nextPageToken: offset + 1 < revisions.length ? String(offset + 1) : undefined });
    }
    if (url.pathname === '/upload/drive/v3/files' && options.method === 'POST') {
      const metadata = JSON.parse(options.body);
      assert.deepEqual(metadata.parents, ['appDataFolder']);
      assert.equal(url.searchParams.get('uploadType'), 'resumable');
      const id = String(sessions.size + 1);
      sessions.set(id, metadata);
      return new Response(null, { headers: { Location: `https://www.googleapis.com/upload/${id}` } });
    }
    const id = url.pathname.split('/').pop();
    if (options.method === 'PUT' && sessions.has(id)) {
      if (drive.rejectUpload) return new Response(null, { status: 500 });
      const file = { id, description: sessions.get(id).description, createdTime: new Date().toISOString() };
      revisions.push({ file, body: options.body });
      return Response.json({ id });
    }
    assert.equal(url.searchParams.get('alt'), 'media');
    drive.downloads++;
    return new Response(revisions.find(revision => revision.file.id === id).body);
  });
  return drive;
}

function saveText(text) {
  return write(['texts'], ({ texts }) => texts.put({ id: 'text', text }));
}

test('uploads changed data once and restores it to an empty installation', async t => {
  const drive = mockDrive(t);
  await restoreData(empty);
  assert.equal((await syncDrive('test-token')).status, 'empty');
  await saveText('Hei');
  assert.equal((await syncDrive('test-token')).status, 'uploaded');
  assert.equal((await syncDrive('test-token')).status, 'current');
  assert.equal(drive.revisions.length, 1);
  assert.deepEqual((await exportData()).settings, {});

  await restoreData(empty);
  assert.equal((await syncDrive('test-token')).status, 'restored');
  assert.deepEqual((await exportData()).texts, [{ id: 'text', text: 'Hei' }]);
  assert.equal((await getDriveSyncState()).accountId, 'test-account');
  assert.equal(drive.revisions.length, 1);
});

test('defers a Drive restore during study while allowing automatic uploads', async t => {
  const drive = mockDrive(t);
  const studying = { canRestoreNow: () => false };
  await restoreData(empty);
  await saveText('Local text');
  assert.equal((await syncDrive('test-token', studying)).status, 'uploaded');

  await restoreData(empty);
  assert.equal((await syncDrive('test-token', studying)).status, 'restore-pending');
  assert.equal(drive.downloads, 0);
  assert.deepEqual(await exportData(), empty);
  assert.equal(await getDriveSyncState(), undefined);
  assert.equal((await syncDrive('test-token')).status, 'restored');
  assert.equal((await exportData()).texts[0].text, 'Local text');
});

test('keeps divergent edits until a copy is chosen and preserves both prior copies', async t => {
  const drive = mockDrive(t);
  await restoreData(empty);
  await saveText('Original');
  await syncDrive('test-token');
  const firstDevice = await getDriveSyncState();
  await saveText('Drive edit');
  await syncDrive('test-token');

  // The first device continued editing the original copy while offline.
  await saveText('Local edit');
  await write(['settings'], ({ settings }) => settings.put(firstDevice, 'googleDriveSync'));
  const conflict = await syncDrive('test-token');
  assert.equal(conflict.status, 'conflict');
  assert.equal(drive.revisions.length, 2);
  assert.equal((await exportData()).texts[0].text, 'Local edit');

  const resolution = { key: conflict.key, copy: conflict.heads[0].id };
  await saveText('Newer local edit');
  assert.equal((await syncDrive('test-token', { resolution })).status, 'conflict');
  await saveText('Local edit');
  assert.equal((await syncDrive('test-token', { resolution })).status, 'restored');
  assert.equal((await exportData()).texts[0].text, 'Drive edit');
  assert.deepEqual(JSON.parse(drive.revisions.at(-1).file.description).parents, ['2', '3']);
  assert.equal((await syncDrive('test-token')).status, 'current');
});

test('resolves overlapping Drive revisions without replacing either uploaded file', async t => {
  const drive = mockDrive(t);
  await restoreData(empty);
  await saveText('Original');
  await syncDrive('test-token');
  const originalState = await getDriveSyncState();
  await saveText('First device');
  await syncDrive('test-token');

  // The second device starts its upload while Drive's listing still shows only the original.
  const firstUpload = drive.revisions.pop();
  await write(['settings'], ({ settings }) => settings.put(originalState, 'googleDriveSync'));
  await saveText('Second device');
  await syncDrive('test-token');
  drive.revisions.push(firstUpload);

  const conflict = await syncDrive('test-token');
  assert.equal(conflict.status, 'conflict');
  assert.deepEqual(conflict.heads.map(revision => revision.id).sort(), ['2', '3']);
  const resolution = { key: conflict.key, copy: 'local' };
  assert.equal((await syncDrive('test-token', { resolution })).status, 'uploaded');
  assert.equal(drive.revisions.length, 4);
  assert.deepEqual(JSON.parse(drive.revisions.at(-1).file.description).parents, ['2', '3']);
  assert.equal((await syncDrive('test-token', { resolution })).status, 'stale');
  assert.equal((await exportData()).texts[0].text, 'Second device');
});

test('rejects account changes, corrupted copies, and local writes during a restore', async t => {
  const drive = mockDrive(t);
  await restoreData(empty);
  await saveText('Saved');
  await syncDrive('test-token');
  const state = await getDriveSyncState();
  drive.account = 'different-account';
  await assert.rejects(syncDrive('test-token'), /previously used/);
  assert.deepEqual(await getDriveSyncState(), state);

  drive.account = state.accountId;
  await saveText('Unsigned local changes');
  drive.rejectUpload = true;
  await assert.rejects(syncDrive('test-token'), /500/);
  assert.deepEqual(await getDriveSyncState(), state);
  drive.rejectUpload = false;

  await restoreData(empty);
  const original = drive.revisions[0].body;
  drive.revisions[0].body = new Blob(['broken']);
  await assert.rejects(syncDrive('test-token'));
  assert.deepEqual(await exportData(), empty);

  drive.revisions[0].body = original;
  await assert.rejects(syncDrive('test-token', {
    async applyRestore(restore) {
      await saveText('Just written');
      return restore();
    }
  }), /Local data changed/);
  assert.equal((await exportData()).texts[0].text, 'Just written');
});


test('syncs a reading position with its text to another installation', async t => {
  mockDrive(t);
  await restoreData(empty);
  await saveText('Hei der');
  await saveReadingPosition('text', 'Hei der', 2);
  assert.equal((await syncDrive('test-token')).status, 'uploaded');
  await restoreData(empty);
  assert.equal((await syncDrive('test-token')).status, 'restored');
  assert.equal((await exportData()).texts[0].readingPosition, 2);
  await saveReadingPosition('text', 'Hei der', 4);
  assert.equal((await syncDrive('test-token')).status, 'uploaded');
  await restoreData(empty);
  assert.equal((await syncDrive('test-token')).status, 'restored');
  assert.equal((await exportData()).texts[0].readingPosition, 4);
});
