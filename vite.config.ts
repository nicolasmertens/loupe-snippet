import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    minify: true,
    target: 'es2019',
    lib: {
      entry: 'src/loupe.ts',
      name: 'Loupe',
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
