// Visual QA only: swaps the database client for an in-memory mock.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), {
    name: 'mock-db',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!importer || !/\/db$/.test(source) || source.startsWith('@')) return null;
      const abs = path.resolve(path.dirname(importer), source);
      if (abs === path.resolve(__dirname, 'src/lib/db')) return path.resolve(__dirname, 'tests/mock/db.ts');
      return null;
    },
  }],
});
