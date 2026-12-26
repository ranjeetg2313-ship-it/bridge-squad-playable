import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('three.core')) {
            return 'three-core';
          }
          if (id.includes('node_modules/three')) {
            return 'three-engine';
          }
          return undefined;
        },
      },
    },
  },
});
