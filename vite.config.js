import { defineConfig } from 'vite'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

export default defineConfig({
  base: './',
  server: { strictPort: true },
  build: { sourcemap: false },
  plugins: [{
    name: 'orion-offline',
    apply: 'build',
    writeBundle({dir}) {
      const shell = ['index.html', 'orion.svg', 'campus.webp', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'app.webmanifest',
        ...readdirSync(join(dir, 'assets')).sort().map(name => 'assets/' + name)]
      const template = readFileSync('scripts/service-worker.js', 'utf8')
      const hash = createHash('sha256').update(template)
      for (const file of shell) hash.update(file).update(readFileSync(join(dir, file)))
      writeFileSync(join(dir, 'sw.js'), template.replace('__VERSION__', hash.digest('hex').slice(0,16))
        .replace('__ASSETS__', JSON.stringify(shell)))
    },
  }],
})
