import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    minify: true,
    target: 'es2019',
    lib: {
      entry: 'src/loupe.ts',
      name: 'LoupeSnippetBundle',
      formats: ['iife'],
      fileName: () => 'loupe.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
