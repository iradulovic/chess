import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// `npm run dev` also starts the Worker on 8787; the page talks to it through this proxy.
export default defineConfig({
  plugins: [react()],
  build: { target: 'es2023', assetsDir: 'static' },
  server: { port: 5173, proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
})
