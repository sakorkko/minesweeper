import { createHash } from 'node:crypto'
import { globSync, readFileSync, writeFileSync } from 'node:fs'

// Include Vite's hashed bundles and every public asset, even tracks not played yet.
const files = globSync('**/*.*', { cwd: 'dist', exclude: ['sw.js'] })
  .map(file => file.replaceAll('\\', '/')).sort()

const version = createHash('sha256').update(readFileSync(import.meta.filename))
for (const file of files) version.update(file).update(readFileSync('dist/' + file))

writeFileSync('dist/sw.js', `
const scope = self.registration.scope
const prefix = 'minebound:' + scope + ':'
const current = prefix + '${version.digest('hex').slice(0,16)}'
const files = ${JSON.stringify(files)}

self.oninstall = event => event.waitUntil(
  caches.open(current).then(cache => cache.addAll(
    files.map(file => new Request(new URL(file, scope), { cache: 'reload' }))
  ))
)

self.onactivate = event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== current) await caches.delete(key)
  }
  await self.clients.claim()
})())

self.onfetch = event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return
  const path = request.url.slice(scope.length).split('?')[0] || 'index.html'
  if (!files.includes(path)) return
  event.respondWith(caches.open(current).then(async cache =>
    await cache.match(new URL(path, scope)) || fetch(request)
  ))
}
`)
