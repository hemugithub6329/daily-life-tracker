import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'production-shell',
      apply: 'build',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return html.replace('<head>', `<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'self'">`)
        }
      },
      generateBundle(_options, bundle) {
        this.emitFile({ type: 'asset', fileName: 'offline-assets.json', source: JSON.stringify(Object.keys(bundle)) })
      }
    }
  ],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'esnext', // Support top-level await for Capacitor plugins
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
      },
    },
  },
  publicDir: 'public',
  server: {
    host: true,
  }
})
