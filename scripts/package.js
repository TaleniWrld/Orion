// A curated source archive prevents a local directory, backups or test downloads
// from ending up in the shareable package.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { zipSync } from 'fflate'

const read = file => new Uint8Array(readFileSync(file))
const files = (dir, allowed) => readdirSync(dir)
  .filter(name => allowed.test(name))
  .map(name => dir + '/' + name)

const source = [
  'windows/build.mjs','windows/icons.mjs','windows/Orion.cs','windows/Orion.ico','windows/Install Orion.cmd','windows/Read me.txt',
  'windows/package.json','windows/package-lock.json',
  'docs/logos/aperture-variations/C2-iris.svg',
  'docs/logos/options.png','docs/logos/atlas.svg','docs/logos/north.svg','docs/logos/belt.svg','docs/logos/aperture.svg',
  'docs/dashboard-dark.png','docs/timetable.png','docs/practice.png','docs/mobile.png',
  'server/sync.js','Dockerfile','compose.yaml','Caddyfile','.dockerignore','docs/sync.md',
  'scripts/service-worker.js', 'macos/build.sh', 'macos/Info.plist', ...files('macos', /^[\w-]+\.swift$/),
  'mobile/README.md', 'mobile/sync-web.mjs',
  'mobile/ios/Orion/Info.plist', 'mobile/ios/Orion/OrionApp.swift', 'mobile/ios/Orion/ContentView.swift',
  'mobile/ios/Orion/BundledSchemeHandler.swift', 'mobile/ios/Orion/NativeBridge.swift',
  'mobile/ios/Orion.xcodeproj/project.pbxproj',
  'mobile/ios/Orion/Assets.xcassets/Contents.json',
  'mobile/ios/Orion/Assets.xcassets/AppIcon.appiconset/Contents.json',
  'mobile/ios/Orion/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png',
  'mobile/ios/Orion/Assets.xcassets/LaunchBackground.colorset/Contents.json',
  'mobile/android/settings.gradle.kts', 'mobile/android/build.gradle.kts', 'mobile/android/gradle.properties',
  'mobile/android/app/build.gradle.kts', 'mobile/android/app/proguard-rules.pro',
  'mobile/android/app/src/main/AndroidManifest.xml',
  'mobile/android/app/src/main/java/app/orion/android/MainActivity.kt',
  'mobile/android/app/src/main/java/app/orion/android/ReminderReceiver.kt',
  'mobile/android/app/src/main/res/values/strings.xml',
  'mobile/android/app/src/main/res/values/colors.xml',
  'mobile/android/app/src/main/res/values/themes.xml',
  'mobile/android/app/src/main/res/mipmap-mdpi/ic_launcher.png',
  'mobile/android/app/src/main/res/mipmap-hdpi/ic_launcher.png',
  'mobile/android/app/src/main/res/mipmap-xhdpi/ic_launcher.png',
  'mobile/android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png',
  'mobile/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
  'public/icon-180.png', 'public/icon-192.png', 'public/icon-512.png', 'public/app-icon.svg', 'public/app.webmanifest',
  'README.md', '.gitignore', '.github/workflows/check.yml', '.github/workflows/pages.yml', 'index.html', 'package.json',
  'package-lock.json', 'vite.config.js', 'scripts/package.js', 'docs/dashboard.png', 'docs/planner.png',
  'public/orion.svg', 'public/campus.webp', 'public/third-party.txt',
  ...files('src', /^[a-z-]+\.(?:js|jsx|css)$/),
  ...files('tests', /^test-[a-z-]+\.js$/),
]

const site = ['index.html','sw.js','app.webmanifest','icon-180.png','icon-192.png','icon-512.png','app-icon.svg', 'orion.svg', 'campus.webp', 'third-party.txt', ...files('dist/assets', /\.(?:m?js|woff2?|ttf|css)$/).map(path => path.slice(5))]
mkdirSync('output', { recursive: true })
for (const [name, paths, root] of [['source', source, ''], ['site', site, 'dist/']]) {
  const archive = Object.fromEntries(paths.map(path => [path, read(root + path)]))
  const dest = 'output/orion-' + name + '.zip'
  writeFileSync(dest, zipSync(archive, { level: 6 }))
  console.log(dest, paths.length, 'files')
}
