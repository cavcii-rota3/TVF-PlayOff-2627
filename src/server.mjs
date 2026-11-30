import { createServer } from 'node:http'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fetchStandings, season } from './tvf.mjs'
import { applyEligibility } from './eligibility.mjs'

const cachePath = resolve(process.env.CACHE_FILE || '.cache/standings.json')
const refreshInterval = 15 * 60 * 1000
let snapshot = null
let lastAttempt = 0
let refreshError = false
let refreshRequest

for (const path of [cachePath, new URL('../data/initial.json', import.meta.url)]) {
  try {
    const value = JSON.parse(await readFile(path, 'utf8'))
    if (value.season === season && value.groups?.length === 16 && value.firstLeagueTeams?.length &&
        (!snapshot || Date.parse(value.fetchedAt) > Date.parse(snapshot.fetchedAt))) snapshot = value
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Puan durumu dosyası okunamadı:', error.message)
  }
}

function refresh() {
  if (refreshRequest) return refreshRequest
  lastAttempt = Date.now()
  refreshRequest = (async () => {
    try {
      snapshot = await fetchStandings()
      refreshError = false
      try {
        await mkdir(dirname(cachePath), { recursive: true })
        await writeFile(`${cachePath}.tmp`, JSON.stringify(snapshot))
        await rename(`${cachePath}.tmp`, cachePath)
      } catch (error) {
        console.warn('Puan durumu diske kaydedilemedi:', error.message)
      }
    } catch (error) {
      refreshError = true
      console.error('TVF puan durumu alınamadı:', error.message, error.cause?.code ?? '')
    } finally {
      refreshRequest = undefined
    }
  })()
  return refreshRequest
}

const files = {
  '/': ['index.html', 'text/html'],
  '/app.mjs': ['app.mjs', 'text/javascript'],
  '/playoff.mjs': ['playoff.mjs', 'text/javascript'],
  '/styles.css': ['styles.css', 'text/css'],
  '/fonts/barlow-condensed-bold.ttf': ['fonts/barlow-condensed-bold.ttf', 'font/ttf'],
}

createServer(async (request, response) => {
  const path = request.url.split('?')[0]
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('X-Robots-Tag', 'noindex')
  response.setHeader('Cache-Control', 'no-store')
  if (path === '/health' && request.method === 'GET') return response.end('ok')
  if ((path === '/api/standings' && request.method === 'GET') || (path === '/api/refresh' && request.method === 'POST')) {
    const manual = path === '/api/refresh'
    const expired = !snapshot || Date.now() - Date.parse(snapshot.fetchedAt) >= refreshInterval
    if (manual) {
      if (refreshRequest || Date.now() - lastAttempt >= 30_000) await refresh()
    } else if (!snapshot && refreshRequest) {
      await refreshRequest
    } else if (expired && Date.now() - lastAttempt >= refreshInterval) {
      const pending = refresh()
      if (!snapshot) await pending
    }
    response.writeHead(snapshot ? 200 : 503, { 'content-type': 'application/json; charset=utf-8' })
    return response.end(JSON.stringify({
      snapshot: snapshot && applyEligibility(snapshot),
      refreshError, refreshing: Boolean(refreshRequest),
      retryAfter: Math.max(0, Math.ceil((lastAttempt + 30_000 - Date.now()) / 1000)),
    }))
  }
  const file = Object.hasOwn(files, path) && files[path]
  if (!file || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(404)
    return response.end()
  }
  try {
    const body = await readFile(new URL(`../public/${file[0]}`, import.meta.url))
    response.writeHead(200, { 'content-type': `${file[1]}; charset=utf-8` })
    response.end(request.method === 'HEAD' ? undefined : body)
  } catch (error) {
    console.error(error.message)
    response.writeHead(500)
    response.end()
  }
}).listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', function () {
  console.log(`Rota play-off: http://${this.address().address}:${this.address().port}`)
})
