import { defineConfig } from 'vite';
import { resolve } from 'path';

// Two pages: the planner (index.html) and the step-by-step build guide (guide.html).
export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        guide: resolve(import.meta.dirname, 'guide.html'),
      },
    },
  },
});
