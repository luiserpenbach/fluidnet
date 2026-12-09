import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';

// The workspace version from Cargo.toml, shown in the About and Licence pages.
const version = /^version\s*=\s*"([^"]+)"/m.exec(fs.readFileSync(new URL('../Cargo.toml', import.meta.url), 'utf8'))?.[1] ?? 'dev';

export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __FLUIDNET_VERSION__: JSON.stringify(version) },
  server: { fs: { allow: ['..'] } },
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true, entryFileNames: 'app.js', assetFileNames: 'app.[ext]' } },
  },
  worker: { format: 'es' },
});
