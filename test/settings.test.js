import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { read, write } from '../src/backend/db.ts';
import { SettingsStore } from '../src/backend/settings.ts';

test('migrates legacy card front modes and persists percentage changes', async () => {
  for (const [mode, expected] of [['english', '0'], ['mixed', '50'], ['norwegian', '100']]) {
    const migrated = SettingsStore.normalize({ cardFrontMode: mode, norskFrontPercent: '70' });
    assert.equal(migrated.norskFrontPercent, expected);
    assert.equal('cardFrontMode' in migrated, false);
  }
  await write(['settings'], ({ settings }) => settings.put({ cardFrontMode: 'mixed', norskFrontPercent: '30' }, 'app'));
  await SettingsStore.save({ norskFrontPercent: '70' });
  const saved = await read(['settings'], ({ settings }) => settings.get('app'));
  assert.equal(saved.norskFrontPercent, '70');
  assert.equal('cardFrontMode' in saved, false);
  for (const percent of ['0', '30', '50', '70', '100']) {
    await SettingsStore.save({ norskFrontPercent: percent });
    assert.equal(SettingsStore.normalize(await read(['settings'], ({ settings }) => settings.get('app'))).norskFrontPercent, percent);
  }
});
