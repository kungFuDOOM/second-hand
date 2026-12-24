import { readdirSync } from 'node:fs';
import { defineConfig } from 'vite';

// The voice lines that have been recorded. A line that has not shows as text, without a failed request.
const voiceFiles = readdirSync(new URL('./public/assets/audio/voice', import.meta.url));

export default defineConfig({
  base: '/second-hand/',
  define: { __VOICE_FILES__: JSON.stringify(voiceFiles) },
  build: {
    target: 'es2022',
    sourcemap: false,
    outDir: 'dist',
    assetsDir: 'assets',
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
