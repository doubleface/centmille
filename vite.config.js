import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const DEV_CACHE_NAME = 'centmille-dev'

const renderCacheName = (source, cacheName) => source.replaceAll('__SW_CACHE_NAME__', cacheName)

const renderWorker = (source, cacheName, cardPictures) =>
  renderCacheName(source, cacheName).replace('__SW_CARD_PICTURES__', cardPictures.join(' '))

// A commit that only touches these publishes the same files as the one before it, so it keeps that
// commit's version, as it keeps its cache name. Anything not listed counts as published.
const UNPUBLISHED = [
  ':(exclude).github',
  ':(exclude)docs',
  ':(exclude)e2e',
  ':(exclude)*.spec.*',
  ':(exclude,glob)*.md',
]

// The commit's own date, never the time of the build: publishing a commit twice must not give it
// two versions.
const describeBuild = (root) => {
  const isPublication = process.env.GITHUB_ACTIONS === 'true'
  try {
    const log = ['log', '-1', '--format=%cs %H', '--', '.', ...UNPUBLISHED]
    const stdio = ['ignore', 'pipe', 'ignore']
    const commit = execFileSync('git', log, { cwd: root, encoding: 'utf8', stdio })
    const [, date, code] = commit.match(/^(\S+) (.{7})/)
    return `${isPublication ? date : 'dev'} ${code}`
  } catch (error) {
    // A copy without git or its history still builds and runs, but nobody could tell which
    // commit a publication came from.
    if (isPublication) throw error
    return 'dev'
  }
}

const renderPage = (html, cacheName, root) =>
  renderCacheName(html, cacheName).replace('__APP_VERSION__', describeBuild(root))

// Hashes every published file while the placeholders are still unreplaced, so the name and the
// version can be written into index.html without changing what the name was derived from: a new
// version of identical files must not look like an update.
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

const injectBuildIdentity = () => ({
  name: 'inject-build-identity',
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
    return server ? renderPage(html, DEV_CACHE_NAME, server.config.root) : html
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
    rewrite('index.html', (source) => renderPage(source, cacheName, this.environment.config.root))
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
  plugins: [react(), inlineBundle(), injectBuildIdentity()],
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
