# Repository Guidelines

## Project Structure & Module Organization

- `index.html` defines the views and navigation for Norsk Flashkort, a static Vite app for learning Norwegian vocabulary.
- `public/ui/` contains browser scripts organized by view. `styles/` holds shared and view-specific CSS. Icons, the web manifest, and audio clips live in `public/`.
- `src/` contains application logic, including IndexedDB storage, FSRS scheduling, vocabulary, and backup and import handling. `src/main.js` exposes `AppApi` to the view scripts.
- `test/` contains automated tests. `backup/apps-script/` preserves the earlier Google Apps Script implementation. `dist/` is generated build output.

## Build, Test, and Development Commands

Use Node.js 24 or later.

- `npm ci` installs dependencies from `package-lock.json`.
- `npm run dev` starts Vite on port 5173. `npm start` runs the same command.
- `npm test` runs the automated suite.
- `npm run build` generates the static site in `dist/` using the `/norsk-flashcard/` base path.
- `npm run preview` serves the production build locally after building.

## Coding Style & Naming Conventions

Use two-space indentation in JavaScript and CSS. Follow nearby JavaScript style with single-quoted strings, semicolons, camelCase functions and variables, and PascalCase classes. Use ES modules with explicit `.js` import extensions in `src/`. Keep `public/ui/` scripts compatible with the shared browser scope and their load order in `index.html`. The project has no configured lint or format script.

## Testing Guidelines

Name test files `test/<feature>.test.js` and describe the behavior in each `test()` name. Use `node:test`, `node:assert/strict`, and `fake-indexeddb/auto` when exercising IndexedDB. Run a single file with `node --test test/scheduler.test.js`. The project has no configured coverage threshold. For UI changes, verify the affected flow in a browser and check touch interactions when relevant.

## Commit & Pull Request Guidelines

Use short, imperative commit subjects, such as `Show daily study results in the streak calendar`. In the PR description, summarize the behavior change, note which checks you ran, and link the relevant issue if one exists. Include screenshots for visible UI changes.
