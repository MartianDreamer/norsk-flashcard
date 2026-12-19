import { defineConfig } from 'vite';
import { pwaBuild } from './scripts/pwa-build.js';

export default defineConfig({
  base: '/norsk-flashcard/',
  plugins: [pwaBuild()]
});
