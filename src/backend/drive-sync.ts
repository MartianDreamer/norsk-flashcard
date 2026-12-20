import { decodeBackup, encodeBackup, readBackup, replaceBackup, type Backup } from './backup.ts';
import { read, stores, write } from './db.ts';

type DriveRequest = ReturnType<typeof driveApi>;
type SyncState = { accountId: string; digest: string; time: number };

interface Revision {
  id: string;
  date: string;
  digest: string;
  parents: string[];
}

interface RevisionPage {
  incompleteSearch?: boolean;
  nextPageToken?: string;
  files?: { id: string; createdTime: string; description?: string }[];
}

interface SyncOptions {
  resolution?: { key: string; copy: string };
  canRestoreNow?: () => boolean;
  applyRestore?: (restore: () => Promise<{ status: string }>) => Promise<{ status: string }>;
}

export const driveScope = 'https://www.googleapis.com/auth/drive.appdata';
const driveOrigin = 'https://www.googleapis.com';
const revisionName = 'norsk-flashkort-sync.jsonl.gz';
const syncKey = 'googleDriveSync';

export function getDriveSyncState() {
  return read(['settings'], async ({ settings }) => await settings.get(syncKey) as SyncState | undefined);
}

function serialize(data: unknown) {
  return JSON.stringify(data, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
}

async function fingerprint(data: Backup) {
  const bytes = new TextEncoder().encode(serialize(data));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function isEmpty(data: Backup) {
  return stores.every(name => name === 'settings' ? Object.keys(data.settings).length === 0 : (data[name]?.length ?? 0) === 0);
}

function driveApi(accessToken: string) {
  return async (path: string, options: RequestInit = {}) => {
    const url = new URL(path, driveOrigin);
    if (url.origin !== driveOrigin) throw new Error('Google Drive returned an invalid upload address.');
    const response = await fetch(url, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(60_000)
    });
    if (response.status === 401) throw new Error('Google Drive authorization expired. Try syncing again.', { cause: 401 });
    if (!response.ok) throw new Error(`Google Drive request failed (${response.status}). Check Drive API access and try again.`);
    return response;
  };
}

async function listRevisions(request: DriveRequest) {
  const query = new URLSearchParams({
    spaces: 'appDataFolder', q: `name = '${revisionName}'`, pageSize: '100',
    fields: 'incompleteSearch,nextPageToken,files(id,createdTime,description)'
  });
  const revisions = new Map<string, Revision>();
  do {
    const result = await (await request(`/drive/v3/files?${query}`)).json() as RevisionPage;
    if (result.incompleteSearch) throw new Error('Google Drive could not list all sync copies. Try again.');
    for (const file of result.files ?? []) {
      const metadata = JSON.parse(file.description ?? 'null') as Partial<{ version: number; digest: string; parents: string[] }> | null;
      if (metadata?.version !== 1 || !metadata.digest || !/^[a-f0-9]{64}$/.test(metadata.digest) ||
          !Array.isArray(metadata.parents) || !metadata.parents.every(id => typeof id === 'string')) {
        throw new Error('Google Drive contains an unsupported sync copy.');
      }
      revisions.set(file.id, { id: file.id, date: file.createdTime, digest: metadata.digest, parents: metadata.parents });
    }
    if (!result.nextPageToken) break;
    query.set('pageToken', result.nextPageToken);
  } while (true);
  return [...revisions.values()];
}

async function uploadRevision(request: DriveRequest, data: Backup, digest: string, parents: string[]) {
  const blob = await encodeBackup(data);
  // Create an immutable revision so overlapping uploads cannot overwrite each other.
  const response = await request('/upload/drive/v3/files?uploadType=resumable&fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': blob.type },
    body: JSON.stringify({
      name: revisionName, parents: ['appDataFolder'], mimeType: blob.type,
      description: JSON.stringify({ version: 1, digest, parents })
    })
  });
  const session = response.headers.get('Location');
  if (!session) throw new Error('Google Drive did not start the upload.');
  const uploaded = await request(session, { method: 'PUT', body: blob });
  const { id } = await uploaded.json() as { id?: string };
  if (!id) throw new Error('Google Drive did not confirm the upload.');
  return id;
}

async function downloadRevision(request: DriveRequest, revision: Revision) {
  const response = await request(`/drive/v3/files/${encodeURIComponent(revision.id)}?alt=media`);
  const data = await decodeBackup(await response.blob());
  if (await fingerprint(data) !== revision.digest) throw new Error('Google Drive returned a damaged sync copy.');
  return data;
}

export async function syncDrive(accessToken: string, { resolution, canRestoreNow = () => true, applyRestore = restore => restore() }: SyncOptions = {}) {
  const request = driveApi(accessToken);
  const [local, account, revisions] = await Promise.all([
    read(stores, async db => ({ data: await readBackup(db), base: await db.settings.get(syncKey) as SyncState | undefined })),
    request('/drive/v3/about?fields=user(permissionId)').then(async response => await response.json() as { user?: { permissionId?: string } }),
    listRevisions(request)
  ]);
  const accountId = account.user?.permissionId;
  if (!accountId) throw new Error('Google Drive could not identify the signed-in account.');
  if (local.base && accountId !== local.base.accountId) {
    throw new Error('Choose the Google account previously used to sync this device.', { cause: 'account' });
  }

  const digest = await fingerprint(local.data);
  const superseded = new Set(revisions.flatMap(revision => revision.parents));
  const heads = revisions.filter(revision => !superseded.has(revision.id));
  if (revisions.length && !heads.length) throw new Error('Google Drive returned invalid sync history.');
  const parentIds = heads.map(revision => revision.id).sort();
  const latest = heads[0];
  const oneDriveCopy = latest && heads.every(revision => revision.digest === latest.digest);
  const baseDigest = local.base?.digest;
  const empty = isEmpty(local.data);
  const localIsUnchanged = digest === baseDigest && revisions.some(revision => revision.digest === baseDigest);
  const canRestore = localIsUnchanged || (empty && !local.base);
  const driveIsUnchanged = latest?.digest === baseDigest;
  const needsChoice = latest && (!oneDriveCopy || (digest !== latest.digest && !driveIsUnchanged && !canRestore));
  if (resolution && !needsChoice) return { status: 'stale' };
  let download: Revision | undefined;
  let upload = false;

  if (!latest) {
    if (empty) return { status: 'empty' };
    upload = true;
  } else if (needsChoice) {
    const key = JSON.stringify([accountId, digest, parentIds]);
    if (resolution?.key !== key) return { status: 'conflict', key, heads };
    upload = true;
    if (resolution.copy !== 'local') {
      download = heads.find(revision => revision.id === resolution.copy);
      if (!download) return { status: 'conflict', key, heads };
    }
  } else if (digest !== latest.digest) {
    if (driveIsUnchanged) upload = true;
    else download = latest;
  }

  if (download && !canRestoreNow()) return { status: 'restore-pending' };
  const incoming = download && await downloadRevision(request, download);
  if (upload) {
    if (incoming && !empty && !revisions.some(revision => revision.digest === digest)) {
      // Preserve unsynced local edits as a separate revision before adopting the chosen copy.
      parentIds.push(await uploadRevision(request, local.data, digest, []));
    }
    await uploadRevision(request, incoming || local.data, download?.digest ?? digest, parentIds);
  }

  const finish = () => write(stores, async db => {
    const current = await readBackup(db);
    const changed = serialize(current) !== serialize(local.data);
    const base = await db.settings.get(syncKey);
    if (serialize(base) !== serialize(local.base) || (changed && incoming)) {
      throw new Error('Local data changed during sync. Try syncing again.');
    }
    if (incoming) await replaceBackup(db, incoming);
    await db.settings.put({ accountId, digest: download?.digest ?? digest, time: Date.now() }, syncKey);
    return { status: incoming ? 'restored' : changed ? 'changed' : upload ? 'uploaded' : 'current' };
  });
  if (!incoming) return finish();
  if (!canRestoreNow()) return { status: 'restore-pending' };
  return applyRestore(finish);
}
