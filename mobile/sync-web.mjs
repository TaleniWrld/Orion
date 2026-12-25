// Sync the built offline web app (dist/) into the native iOS and Android projects.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const dist = 'dist'
if (!existsSync(join(dist, 'index.html'))) {
  console.error('Run npm run build before syncing mobile assets.')
  process.exit(1)
}

const targets = [
  'mobile/ios/Orion/www',
  'mobile/android/app/src/main/assets/www',
]

for (const target of targets) {
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })
  cpSync(dist, target, { recursive: true })
  console.log('Synced', dist, '->', target)
}
