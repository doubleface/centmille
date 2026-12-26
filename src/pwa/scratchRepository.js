import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const IDENTITY = {
  GIT_AUTHOR_NAME: 'Centmille',
  GIT_AUTHOR_EMAIL: 'centmille@example.org',
  GIT_COMMITTER_NAME: 'Centmille',
  GIT_COMMITTER_EMAIL: 'centmille@example.org',
  GIT_CONFIG_GLOBAL: os.devNull,
}

/** For tests: this app in a git repository of its own, where a test can commit and publish. */
export const createScratchRepository = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'centmille-version-'))
  for (const entry of ['index.html', 'public', 'src', 'docs']) {
    fs.cpSync(entry, path.join(root, entry), { recursive: true })
  }
  fs.symlinkSync(path.resolve('node_modules'), path.join(root, 'node_modules'))

  const git = (args, env = {}) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, ...IDENTITY, ...env },
    }).trim()
  git(['init', '--quiet'])

  return {
    root,
    /** Rewrites one file and commits everything; returns the full commit hash. */
    commit({ date, file, rewrite }) {
      if (file) {
        const target = path.join(root, file)
        fs.writeFileSync(target, rewrite(fs.readFileSync(target, 'utf8')))
      }
      git(['add', 'index.html', 'public', 'src', 'docs'])
      git(['commit', '--quiet', '--message', 'change'], { GIT_COMMITTER_DATE: date })
      return git(['rev-parse', 'HEAD'])
    },
    /** Runs the project's build command, as the publication does or as a developer would. */
    build({ isPublication = true } = {}) {
      const env = { ...process.env, GITHUB_ACTIONS: String(isPublication) }
      // The test runner sets it to "test", which makes Vite write source line numbers in the page.
      delete env.NODE_ENV
      const vite = path.resolve('node_modules/vite/bin/vite.js')
      const args = [vite, 'build', '--config', path.resolve('vite.config.js')]
      execFileSync(process.execPath, args, { cwd: root, env, stdio: 'pipe' })
      const page = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8')
      return {
        version: page.match(/<meta name="app-version" content="(.*?)"/)[1],
        worker: fs.readFileSync(path.join(root, 'dist/sw.js'), 'utf8'),
      }
    },
    remove: () => fs.rmSync(root, { recursive: true, force: true }),
  }
}
