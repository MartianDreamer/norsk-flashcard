# Norsk Flashkort

Norsk Flashkort is a browser-based app for learning Norwegian vocabulary. Study flashcards with spaced repetition, read saved texts alongside vocabulary, manage words, and track study achievements. It works as a static site and keeps your learning data in your browser.

## Features

- Review vocabulary with an FSRS spaced-repetition scheduler and optional automatic answer reveal.
- Read saved texts and study matching vocabulary in context.
- Browse and add words, listen to pronunciation, and optionally use Gemini to help fill in word details.
- Track study activity and achievements, export or restore backups, and optionally sync through Google Drive.

## Project structure

- `index.html` contains the app's views and navigation.
- `public/ui/` contains browser UI behavior for study, reading, words, settings, audio, and achievements.
- `src/` contains the data layer, IndexedDB access, scheduling, imports and backups, and application entry point. `src/data/` holds bundled data.
- `styles/` contains styles grouped by view and shared components.
- `test/` contains Node.js tests for scheduling, backups, and achievements.
- `backup/apps-script/` preserves the earlier Apps Script implementation.
- `dist/` is the generated production build.

## Development

Use Node.js 24 or later. Install dependencies and start the Vite development server:

```sh
npm install
npm run dev
```

Open the URL printed by Vite. Other useful commands:

```sh
npm test         # Run the test suite
npm run build    # Build the static site in dist/
npm run preview  # Preview the production build locally
```

The app uses Vite, IndexedDB via `idb`, `ts-fsrs` for scheduling, and `read-excel-file` for spreadsheet imports. Serve production files over HTTPS or localhost; browser data is isolated by origin.

## Data and backups

Vocabulary, reviews, saved texts, settings, and progress archives are stored in IndexedDB on the current browser and origin. The browser may clear this data. Export compressed JSON Lines (`.jsonl.gz`) backups from Settings and keep a copy outside the browser. Import a backup to restore data or transfer it to another device. The app also accepts older JSON backups.

To move data from Google Sheets, download the complete spreadsheet as an Excel (`.xlsx`) file, then use **Settings → Import file**. The importer reads compatible vocabulary, settings, `read_texts`, and `read_word_choices` sheets and skips incompatible sheets. Legacy suggestion and archive sheets use an incompatible scheduler and are skipped. Vocabulary row numbers are preserved. Import replaces existing local data, so export a backup first. Existing Sheets data is not copied automatically.

Gemini auto-fill sends the entered word and API key directly to Google. The key is saved in local browser storage and excluded from exports. Enter it separately in the Home Screen app if you use the app there. Restrict the key and avoid using it on shared devices. Pronunciation uses browser speech when available and Google Translate audio as a network fallback.

## Google Drive sync

On a configured installation, open **Settings → Local data → Sync now** and choose your Google account. Sync after studying and before switching devices. Use the same account on every device. If browser data was cleared, sync on the empty installation to restore your Drive copy. If both copies changed, choose the one to use on all devices. The app syncs whole copies and keeps prior revisions in its private Drive app folder. Your Gemini API key stays in local browser storage.

Choose **Automatic** on each device to check Drive about every two minutes while the app is visible and online. This batches edits and skips uploads when the data matches Drive. Incoming copies apply while you’re in Settings so a restore can reload the app without interrupting a study session. Tap **Sync now** to reconnect after reloading the app or when Google authorization expires. Conflicts pause automatic sync until you choose a copy.

To enable sync for your deployment:

1. Enable the Google Drive API in your Google Cloud project and configure the OAuth consent screen with `https://www.googleapis.com/auth/drive.appdata`. If the app is in external testing, add your Google account as a test user.
2. Create an OAuth client of type **Web application**. Add the production origin, such as `https://martiandreamer.github.io`, under **Authorized JavaScript origins**. Leave out `/norsk-flashcard/`. For local testing, add `http://localhost` and `http://localhost:5173`.
3. Set `VITE_GOOGLE_DRIVE_CLIENT_ID=your-client-id.apps.googleusercontent.com` in `.env.local` and rebuild or deploy. Use the public client ID and keep the client secret out of the frontend.

Sync uses Google's sign-in popup and requires the app to be open. On iOS, Safari and the Home Screen app have separate local data. If sign-in fails from the Home Screen app, you can export its backup and import it into a Safari tab before syncing from there. [Google OAuth setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) · [Drive app data](https://developers.google.com/workspace/drive/api/guides/appdata)

## Publishing

Run `npm run deploy` with push access to the repository. This builds the site and publishes `dist/` to the `gh-pages` branch. Configure GitHub Pages to deploy from that branch. The build uses the `/norsk-flashcard/` base path.

### Home Screen and offline updates

The earlier build shipped an install manifest without a service worker. Launching it online could load a fresh page, but returning to an existing Home Screen window had nothing to check for a new release. The first online launch of a service-worker-enabled build sets up offline use. After that, the app checks on launch and when it returns to the foreground, at most once per minute during normal use. **New version available** appears after the complete build has been cached. Tap **Update** to reload.

To verify a release on iOS, open the previous service-worker-enabled build in Safari and from the Home Screen, then publish a new build and return to each after the check interval. Verify that the update prompt appears, accepting it reloads once, and saved progress is still available. Launch again offline to verify the cached build opens.

## Development support

Development of Norsk Flashkort is supported by OpenAI Codex and Cursor.
