// Visual QA only: swaps the Supabase client for an in-memory mock.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), {
    name: 'mock-supabase',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!importer || !/supabase$/.test(source) || source.startsWith('@')) return null;
      const abs = path.resolve(path.dirname(importer), source);
      if (abs === path.resolve(__dirname, 'src/lib/supabase')) return path.resolve(__dirname, 'tests/mock/supabase.ts');
      return null;
    },
  }],
});
