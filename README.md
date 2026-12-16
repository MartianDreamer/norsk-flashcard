# Norsk Flashkort

A browser-based Norwegian flashcard app. Vocabulary, reviews, saved texts, settings and progress archives are stored in IndexedDB on this browser and origin.

## Run locally

Use Node.js 24 or later.

```sh
npm install
npm run dev
```

Open the URL printed by Vite. Run `npm run build` to create a static site in `dist`. Serve that directory over HTTPS or localhost. Each origin has its own database.

## Move from Google Sheets

In Google Sheets, download the complete spreadsheet as a Microsoft Excel (.xlsx) file. In the app, open Settings, choose Import file, and select the workbook. The importer reads compatible vocabulary, settings, read_texts and read_word_choices sheets, and skips sheets whose structure does not match the app. Legacy suggestion and archive sheets use an incompatible scheduler and are skipped. Vocabulary row numbers are preserved. Import replaces existing local data, so export a JSON backup first.

Export compressed JSON Lines (.jsonl.gz) backups regularly from Settings. Import accepts these backups, older JSON backups, and XLSX workbooks. Browser storage can be cleared or evicted, and does not sync across devices. Import a backup on another browser or device to transfer data. Existing Sheets data is not automatically copied.

OpenAI auto-fill sends the entered word and a session-only OpenAI API key directly to OpenAI. An OpenAI API account and billing are required, and a ChatGPT subscription does not include API access. The key is stored in sessionStorage and is excluded from exports. The key is accessible to scripts and browser extensions during the session. Use a restricted key with spending limits and avoid shared devices. Pronunciation uses browser speech when available and Google Translate audio as a network fallback.

## Publish to GitHub Pages

Run `npm run deploy` with push access to the repository. This builds the site and publishes the output to the `gh-pages` branch. GitHub Pages must be configured to deploy from that branch. The build uses the `/norsk-flashcard/` base path.
