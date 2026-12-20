import { internalIpV4Sync } from "internal-ip";
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { version, dnaVersion } from './package.json';  // Import version from package.json
import wasm from 'vite-plugin-wasm';
import { fileURLToPath } from 'node:url';

// <wal-strip> and <wal-to-pocket> from a local Moss branch (worktree ../../moss-wal-strip,
// branch wal-strip), until a released @theweave/elements has them. As in talking-stickies.
const MOSS_ELEMENTS = '../../moss-wal-strip/libs/elements/dist/elements/';
const mossElement = (file: string) => fileURLToPath(new URL(MOSS_ELEMENTS + file, import.meta.url));

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [svelte(), wasm()],
  resolve: {
    alias: {
      '@theweave/elements/dist/elements/wal-strip.js': mossElement('wal-strip.js'),
      '@theweave/elements/dist/elements/wal-to-pocket.js': mossElement('wal-to-pocket.js'),
    },
    dedupe: [
      '@theweave/api',
      '@shoelace-style/shoelace',
      '@lit/context',
      '@lit/localize',
      'tslib',
      '@holochain-open-dev/elements',
      '@holochain-open-dev/profiles',
      '@holochain-open-dev/stores',
      '@holochain-syn/core',
      'lit',
      '@lit/reactive-element',
    ],
  },
  optimizeDeps: {
    exclude: [
      "@holochain-open-dev/elements/dist/elements/display-error.js"
    ],
  },
  build: {
    minify: false,
    target: [
      'chrome89',
      'firefox89',
      'safari15',
      'edge89',
      'es2022'
    ]
  },
  server: {
    host: "0.0.0.0",
    port: 1420,
    strictPort: true,
    fs: {
      allow: ['..', '../../moss-wal-strip'],
    },
    hmr: {
      protocol: "ws",
      host: internalIpV4Sync(),
      port: 1421,
    },
    watch: {
      usePolling: true
    }
  },
  define: {
    '__APP_VERSION__': JSON.stringify(version),  // Define a global constant
    '__DNA_VERSION__': JSON.stringify(dnaVersion)  // Define a global constant
  },
});

