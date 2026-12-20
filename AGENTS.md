# Repository Guidelines

## Project Structure & Module Organization

- `src/main.ts` bootstraps Angular and configures hash routes for GitHub Pages. `src/app/features/` contains standalone components organized by feature.
- Shared Angular UI and browser integrations live in `src/app/shared/`. Angular application state lives in `src/app/data/`.
- `src/backend/` holds browser-side domain logic, typed data access, IndexedDB, scheduling, backups, external API clients, and the offline service worker.
- Each Angular component has a folder named after the component. Keep its TypeScript file, template, styles, and any spec together. A feature directory can serve as the folder for its main component. `src/styles.css` contains document styles, theme variables, and shared utilities.
- `public/` holds the install manifest, icons, and audio clips. Git history preserves the original Apps Script implementation. `dist/` is generated build output.

## Build, Test, and Development Commands

Use Node.js 24.15+ on the 24.x line or Node.js 26.x.

- `npm ci` installs dependencies from `package-lock.json`.
- `npm run dev` starts Angular CLI on port 5173. `npm start` runs the same command.
- `npm test` runs the domain tests. `npm run test:angular` runs Angular component and service tests. `npm run check` checks strict TypeScript and Angular templates.
- `npm run build` creates the static site and service worker in `dist/` with the `/norsk-flashcard/` base path.
- `npm run preview` serves the production build. `npm run test:e2e` runs desktop and mobile browser regressions against that build.

## Coding Style & Naming Conventions

Use two-space indentation, single-quoted strings, semicolons, camelCase identifiers, and PascalCase classes. Organize Angular code by feature and use standalone components, template bindings, and dependency injection. Name Angular component files `*.component.ts` and injectable service files `*.service.ts`. Use scoped component styles and load shared style files explicitly in the components that use them. Keep direct browser API use in the component, directive, or service that owns the interaction. Use explicit `.ts` extensions for imports between backend modules so Node can run the domain tests directly.

## Testing Guidelines

For domain tests, use `node:test`, `node:assert/strict`, and `fake-indexeddb/auto` when exercising IndexedDB. Run a single file with `node --test test/scheduler.test.js`. For UI changes, verify the affected flow in a browser and check touch interactions when relevant.

## Commit & Pull Request Guidelines

Use short, imperative commit subjects, such as `Show daily study results in the streak calendar`. In the PR description, summarize the behavior change, note which checks you ran, and link the relevant issue if one exists. Include screenshots for visible UI changes.
