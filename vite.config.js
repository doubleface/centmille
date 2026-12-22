import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { SW_CACHE_VERSION } from './src/pwa/cacheVersion.js'

const renderServiceWorker = (source) => source.replaceAll('__SW_CACHE_NAME__', SW_CACHE_VERSION)

const injectSwCacheVersion = () => {
  const serveSw = (req, res, next) => {
    if (req.url?.split('?')[0] !== '/sw.js') {
      next()
      return
    }
    const source = fs.readFileSync(path.resolve('public/sw.js'), 'utf8')
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
    res.end(renderServiceWorker(source))
  }

  return {
    name: 'inject-sw-cache-version',
    configureServer(server) {
      server.middlewares.use(serveSw)
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveSw)
    },
    writeBundle(options) {
      const outDir = options.dir ?? 'dist'
      const swPath = path.join(outDir, 'sw.js')
      if (!fs.existsSync(swPath)) return
      const source = fs.readFileSync(swPath, 'utf8')
      fs.writeFileSync(swPath, renderServiceWorker(source), 'utf8')
    },
  }
}

const inlineBundle = () => ({
  name: 'inline-bundle',
  apply: 'build',
  enforce: 'post',
  transformIndexHtml(html, { bundle }) {
    if (!bundle) return html
    let out = html
    for (const [fileName, chunk] of Object.entries(bundle)) {
      if (chunk.type === 'chunk' && fileName.endsWith('.js')) {
        out = out.replace(
          new RegExp(`<script[^>]*src="[./]*${fileName}"[^>]*></script>`),
          () =>
            `<script type="module">${chunk.code.replace(/<\/script>/gi, '<\\/script>')}</script>`
        )
        delete bundle[fileName]
      } else if (chunk.type === 'asset' && fileName.endsWith('.css')) {
        out = out.replace(
          new RegExp(`<link[^>]*href="[./]*${fileName}"[^>]*>`),
          () => `<style>${chunk.source}</style>`
        )
        delete bundle[fileName]
      }
    }
    return out
  },
})

export default defineConfig({
  base: './',
  plugins: [react(), inlineBundle(), injectSwCacheVersion()],
  preview: {
    allowedHosts: true,
    headers: {
      'Cache-Control': 'public, max-age=3600',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
