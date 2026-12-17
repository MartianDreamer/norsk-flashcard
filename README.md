# Norsk Flashkort

Norsk Flashkort is a browser-based app for learning Norwegian vocabulary. Study flashcards with spaced repetition, read saved texts alongside vocabulary, manage words, and track study achievements. It works as a static site and keeps your learning data in your browser.

## Features

- Review vocabulary with an FSRS spaced-repetition scheduler and optional automatic answer reveal.
- Read saved texts and study matching vocabulary in context.
- Browse and add words, listen to pronunciation, and optionally use Gemini to help fill in word details.
- Track study activity and achievements, and export or restore backups.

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

Vocabulary, reviews, saved texts, settings, and progress archives are stored in IndexedDB on the current browser and origin. Data does not automatically sync between devices and may be cleared or evicted by the browser. Export compressed JSON Lines (`.jsonl.gz`) backups regularly from Settings; import a backup on another device to transfer data. The app also accepts older JSON backups.

To move data from Google Sheets, download the complete spreadsheet as an Excel (`.xlsx`) file, then use **Settings → Import file**. The importer reads compatible vocabulary, settings, `read_texts`, and `read_word_choices` sheets and skips incompatible sheets. Legacy suggestion and archive sheets use an incompatible scheduler and are skipped. Vocabulary row numbers are preserved. Import replaces existing local data, so export a backup first. Existing Sheets data is not copied automatically.

Gemini auto-fill sends the entered word and API key directly to Google. The key is saved in local browser storage and excluded from exports. Enter it separately in the Home Screen app if you use the app there. Restrict the key and avoid using it on shared devices. Pronunciation uses browser speech when available and Google Translate audio as a network fallback.

## Publishing

Run `npm run deploy` with push access to the repository. This builds the site and publishes `dist/` to the `gh-pages` branch. Configure GitHub Pages to deploy from that branch. The build uses the `/norsk-flashcard/` base path.

## Development support

Development of Norsk Flashkort is supported by OpenAI Codex and Cursor.
