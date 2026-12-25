import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const DEV_CACHE_NAME = 'centmille-dev'

const renderCacheName = (source, cacheName) => source.replaceAll('__SW_CACHE_NAME__', cacheName)

const renderWorker = (source, cacheName, cardPictures) =>
  renderCacheName(source, cacheName).replace('__SW_CARD_PICTURES__', cardPictures.join(' '))

// Hashes every published file while the placeholders are still unreplaced, so the name can be
// written into index.html without changing what it was derived from.
const contentCacheName = (outDir) => {
  const hash = createHash('sha256')
  const files = fs
    .readdirSync(outDir, { recursive: true })
    .filter((file) => fs.statSync(path.join(outDir, file)).isFile())
    .sort()
  for (const file of files) {
    const content = fs.readFileSync(path.join(outDir, file))
    hash.update(`${file}\0${content.length}\0`).update(content)
  }
  return `centmille-${hash.digest('hex').slice(0, 12)}`
}

const injectSwCacheName = () => ({
  name: 'inject-sw-cache-name',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url?.split('?')[0] !== '/sw.js') {
        next()
        return
      }
      const source = fs.readFileSync(path.resolve('public/sw.js'), 'utf8')
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
      res.end(renderWorker(source, DEV_CACHE_NAME, []))
    })
  },
  transformIndexHtml(html, { server }) {
    return server ? renderCacheName(html, DEV_CACHE_NAME) : html
  },
  writeBundle(options) {
    const cacheName = contentCacheName(options.dir)
    const cardPictures = fs
      .readdirSync(path.join(options.dir, 'cards'))
      .sort()
      .map((file) => `./cards/${file}`)
    const rewrite = (file, render) => {
      const target = path.join(options.dir, file)
      fs.writeFileSync(target, render(fs.readFileSync(target, 'utf8')))
    }
    rewrite('sw.js', (source) => renderWorker(source, cacheName, cardPictures))
    rewrite('index.html', (source) => renderCacheName(source, cacheName))
  },
})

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
  plugins: [react(), inlineBundle(), injectSwCacheName()],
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
