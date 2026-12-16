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

Gemini auto-fill sends the entered word and API key directly to Google. The key is saved in local browser storage and is excluded from exports. Enter it in the Home Screen app if you use Norsk Flashkort there. Restrict the key and avoid using it on shared devices. Pronunciation uses browser speech when available and Google Translate audio as a network fallback.

## Publish to GitHub Pages

Run `npm run deploy` with push access to the repository. This builds the site and publishes the output to the `gh-pages` branch. GitHub Pages must be configured to deploy from that branch. The build uses the `/norsk-flashcard/` base path.
