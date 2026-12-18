import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// base './' keeps every link relative, so the site works under any folder, such as GitHub Pages' /<repo>/
export default defineConfig({ base: './', plugins: [react()], server: { port: 5173, host: true } });
