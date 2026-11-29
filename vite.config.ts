import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      input: {
        gallery: fileURLToPath(new URL('./index.html', import.meta.url)),
        pelagia: fileURLToPath(new URL('./pelagia/index.html', import.meta.url)),
        europa: fileURLToPath(new URL('./europa/index.html', import.meta.url)),
      },
    },
  },
});
