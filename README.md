# Norsk Flashkort

Norsk Flashkort is a browser-based app for learning Norwegian vocabulary. Study flashcards with spaced repetition, read saved texts alongside vocabulary, manage words, and track study achievements. It works as a static site and keeps your learning data in your browser.

## Features

- Review vocabulary with an FSRS spaced-repetition scheduler and optional automatic answer reveal.
- Read saved texts and study matching vocabulary in context.
- Browse and add words, listen to pronunciation, and optionally use Gemini to help fill in word details.
- Track study activity and achievements, export or restore backups, and optionally sync through Google Drive.
- Use responsive layouts on phones, tablets, laptops, and desktops.

## Project structure

- `src/main.ts` bootstraps Angular and defines the routes. Each tab has its own feature directory in `src/app/features/`.
- `src/backend/` contains the browser-side data layer, learning logic, external API clients, and offline service worker in TypeScript.
- Angular application state lives in `src/app/data/`. Shared UI, gesture handling, and audio live in `src/app/shared/`.
- Each Angular component has a matching folder for its source, template, styles, and any spec. A feature directory serves as the folder for its main component. `src/app/shared/` holds reusable styles, and `src/styles.css` contains global styles and theme variables.
- `public/` holds install icons, the manifest, and swipe audio.
- `test/` contains Node.js tests for domain logic and Playwright tests for the production build. Angular tests live next to the code they exercise.
- Git history preserves the earlier Apps Script implementation.
- `dist/` is the generated production build.

## Development

Use Node.js 24.15+ on the 24.x line or Node.js 26.x. Install dependencies and start the Angular development server.

```sh
npm ci
npm run dev
```

Open the URL printed by Angular CLI, usually `http://localhost:5173/norsk-flashcard/`.

```sh
npm test         # Run the domain tests
npm run test:angular # Run Angular component and service tests
npm run check    # Check TypeScript and Angular templates
npm run build    # Build the static site and offline assets in dist/
npm run preview  # Preview the production build locally
npx playwright install chromium webkit
npm run test:e2e # Exercise the built site on desktop and mobile
```

The app uses standalone Angular components, Angular Router, IndexedDB via `idb`, `ts-fsrs` for scheduling, and `read-excel-file` for spreadsheet imports. Serve production files over HTTPS or localhost; browser data is isolated by origin.

### Responsive layouts

Phones keep bottom navigation and gesture controls. Tablets (768px and wider) use two-column libraries and settings, with visible close and rating buttons on card overlays. Laptops and desktops (1024px and wider) have persistent top navigation and separate study ratings; libraries use three columns at 1280px. Reading text, study cards, and forms keep a comfortable maximum width. Layouts adapt by viewport width on touch devices and installed apps too.

Run `npm run test:e2e -- --project=desktop responsive.spec.js` for viewport, resizing, and touch tablet checks.

## Data and backups

Vocabulary, reviews, saved texts, settings, and progress archives are stored in IndexedDB on the current browser and origin. The browser may clear this data. Export compressed JSON Lines (`.jsonl.gz`) backups from Settings and keep a copy outside the browser. Import a backup to restore data or transfer it to another device. The app also accepts older JSON backups.

To move data from Google Sheets, download the complete spreadsheet as an Excel (`.xlsx`) file, then use **Settings → Import file**. The importer reads compatible vocabulary, settings, `read_texts`, and `read_word_choices` sheets and skips incompatible sheets. Legacy suggestion and archive sheets use an incompatible scheduler and are skipped. Vocabulary row numbers are preserved. Import replaces existing local data, so export a backup first. Existing Sheets data is not copied automatically.

Gemini auto-fill sends the entered word and API key directly to Google. The key is saved in local browser storage and excluded from exports. Enter it separately in the Home Screen app if you use the app there. Restrict the key and avoid using it on shared devices. Pronunciation uses browser speech when available and Google Translate audio as a network fallback.

## Google Drive sync

On a configured installation, open **Settings → Local data → Sync now** and choose your Google account. Sync after studying and before switching devices. Use the same account on every device. If browser data was cleared, sync on the empty installation to restore your Drive copy. If both copies changed, choose the one to use on all devices. The app syncs whole copies and keeps prior revisions in its private Drive app folder. Your Gemini API key stays in local browser storage.

Sync is manual: tap **Sync now** in Settings when you want to upload or restore a Drive copy. Incoming copies apply while you’re in Settings so a restore can reload the app without interrupting a study session. The Google access token stays in memory for the current page session and expires, so you may need to connect again after reloading the app or when authorization expires. If both copies changed, choose the one to use on all devices.

To enable sync for your deployment:

1. Enable the Google Drive API in your Google Cloud project and configure the OAuth consent screen with `https://www.googleapis.com/auth/drive.appdata`. If the app is in external testing, add your Google account as a test user.
2. Create an OAuth client of type **Web application**. Add the production origin, such as `https://martiandreamer.github.io`, under **Authorized JavaScript origins**. Leave out `/norsk-flashcard/`. For local testing, add `http://localhost` and `http://localhost:5173`.
3. Set `GOOGLE_DRIVE_CLIENT_ID=your-client-id.apps.googleusercontent.com` in `.env.local` and rebuild or deploy. Existing `VITE_GOOGLE_DRIVE_CLIENT_ID` settings also work. Use the public client ID.

Sync uses Google's sign-in popup and requires the app to be open. On iOS, Safari and the Home Screen app have separate local data. If sign-in fails from the Home Screen app, you can export its backup and import it into a Safari tab before syncing from there. [Google OAuth setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) · [Drive app data](https://developers.google.com/workspace/drive/api/guides/appdata)

## Publishing

The **Deploy to GitHub Pages** workflow builds every push to `main`, including merged pull requests. It updates the `gh-pages` branch with the built files and publishes the same build to the live site. Set **Settings → Pages → Source** to **GitHub Actions**.

For Google Drive sync in the published app, set the public `GOOGLE_DRIVE_CLIENT_ID` in **Settings → Secrets and variables → Actions → Variables**. The build uses the `/norsk-flashcard/` base path and hash routes so GitHub Pages can serve every tab through the same entry point.

### Home Screen and offline updates

The first online launch sets up offline use. The build caches the shell, route chunks, and bundled audio together. After that, the app checks on launch and when it returns to the foreground, at most once per minute during normal use. **New version available** appears after the complete build has been cached. Tap **Update** to reload.

To verify a release on iOS, open the previous service-worker-enabled build in Safari and from the Home Screen, then publish a new build and return to each after the check interval. Verify that the update prompt appears, accepting it reloads once, and saved progress is still available. Launch again offline to verify the cached build opens.

## Development support

Development of Norsk Flashkort is supported by OpenAI Codex and Cursor.

To find new vocabulary in a saved text, choose **Find words with AI** on its card in Read. Gemini receives the text in sections and locally matched saved vocabulary (first form, English, and any example or note). Review the suggestions before adding them. If an AI request fails, completed suggestions remain available while the failed section retries every 30 seconds; closing the review stops retries.
