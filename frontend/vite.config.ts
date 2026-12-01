import path from 'path';
import { cp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';

const require = createRequire(import.meta.url);
const pdfPackage = require.resolve('pdfjs-dist/package.json');
const pdfAssets = ['cmaps', 'iccs', 'standard_fonts', 'wasm'];

export default defineConfig({
  server: {
    port: 3000,
    host: '127.0.0.1',
    proxy: {
      '/api': process.env.TASKFLOW_API_TARGET || 'http://127.0.0.1:8080',
    },
  },
  plugins: [react(), {
    name: 'pdf-preview-assets',
    apply: 'build',
    async writeBundle({ dir = 'dist' }) {
      const { version } = require(pdfPackage);
      await Promise.all(pdfAssets.map(asset => cp(path.join(path.dirname(pdfPackage), asset),
        path.join(dir, 'assets', 'pdfjs-' + version, asset), { recursive: true })));
    },
  }],
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          content: ['./index.html', './*.tsx', './components/**/*.tsx', './data/*.json'],
        }),
      ],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});
