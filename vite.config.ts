import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import vinext from 'vinext';

export default defineConfig({
  server: { port: 8787, strictPort: true },
  plugins: [tailwindcss(), vinext(), cloudflare({ viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] } })],
});
