// @ts-check
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://miragea-ss.github.io',
  trailingSlash: 'always',
  vite: {
    // Keep production source maps out of the Pages artifact.
    build: { sourcemap: false },
    plugins: [tailwindcss()]
  }
});