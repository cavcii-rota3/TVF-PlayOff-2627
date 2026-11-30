export const season = '2026-2027'
export const standingsUrl = 'https://tvf.org.tr/lig/kadinlar-2-ligi?sekme=puan-durumu'
const firstLeagueUrl = 'https://tvf.org.tr/lig/kadinlar-1-ligi?sekme=puan-durumu'

function decodeAttribute(value) {
  const entities = { quot: '"', apos: "'", '#039': "'", amp: '&', lt: '<', gt: '>' }
  return value.replace(/&(quot|apos|#039|amp|lt|gt);/g, (_, key) => entities[key])
}

function readPage(html) {
  for (const [, attribute] of html.matchAll(/wire:snapshot="([^"]+)"/g)) {
    const snapshot = decodeAttribute(attribute)
    const state = JSON.parse(snapshot)
    if (state.memo?.name === 'league-detail') return { snapshot, state }
  }
  throw new Error('TVF puan durumu bileşeni bulunamadı.')
}

function unwrap(value) {
  if (Array.isArray(value) && value.length === 2 && value[1]?.s === 'arr') return unwrap(value[0])
  if (Array.isArray(value)) return value.map(unwrap)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unwrap(item)]))
  }
  return value
}

function readGroup(state, group, type = 'GR') {
  const { leaguePoints, activeTab } = unwrap(state.data)
  const details = leaguePoints?.grup
  const rows = leaguePoints?.puantablosu
  if (activeTab !== 'puan-durumu' || String(details?.grup) !== String(group) || details?.tur !== type ||
      details?.sezon?.trim() !== season || !Array.isArray(rows) || rows.length < 2) {
    throw new Error(`TVF ${group}. grup verisi doğrulanamadı.`)
  }

  const teams = rows.map((row) => {
    const numbers = [row.SNO, row.O, row.G, row.M, row.P, row.A, row.V]
    if (!row.TAKIMID || !row.TAKIMADI?.trim() || numbers.some((value) => !/^-?\d+$/.test(value))) {
      throw new Error(`TVF ${group}. grup sıralamasında geçersiz satır.`)
    }
    const [rank, played, wins, losses, points, setsWon, setsLost] = numbers.map(Number)
    return { id: String(row.TAKIMID), name: row.TAKIMADI.trim(), rank, played, wins, losses, points, setsWon, setsLost }
  }).sort((a, b) => a.rank - b.rank)

  if (teams.some((team, index) => team.rank !== index + 1) || new Set(teams.map(({ id }) => id)).size !== teams.length) {
    throw new Error(`TVF ${group}. grup sıralaması eksik veya yinelenmiş.`)
  }
  return { number: Number(group), teams }
}

async function request(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`TVF HTTP ${response.status} döndürdü.`)
  return response
}

async function leagueSession(url) {
  const response = await request(url)
  const html = await response.text()
  const page = readPage(html)
  const token = html.match(/data-csrf="([^"]+)"/)?.[1]
  const endpoint = html.match(/data-update-uri="([^"]+)"/)?.[1]
  const cookies = new Map()
  function keepCookies(headers) {
    for (const entry of headers.getSetCookie()) {
      const cookie = entry.split(';', 1)[0]
      cookies.set(cookie.split('=', 1)[0], cookie)
    }
  }
  keepCookies(response.headers)

  return {
    ...page,
    async get(type, group) {
      if (!token || !endpoint || !endpoint.startsWith('/') || endpoint.startsWith('//')) {
        throw new Error('TVF grup filtresi bulunamadı.')
      }
      const result = await request(new URL(endpoint, url), {
        method: 'POST',
        headers: {
          'content-type': 'application/json', 'x-livewire': '', accept: 'application/json',
          cookie: [...cookies.values()].join('; '), origin: new URL(url).origin, referer: url,
        },
        body: JSON.stringify({
          _token: token,
          components: [{ snapshot: page.snapshot, updates: {}, calls: [{ path: '', method: 'setFilter', params: [type, String(group)] }] }],
        }),
      })
      keepCookies(result.headers)
      const body = await result.json()
      return JSON.parse(body.components[0].snapshot)
    },
  }
}

export async function fetchStandings() {
  const session = await leagueSession(standingsUrl)
  const published = unwrap(session.state.data.Types).filter(({ GroupType }) => GroupType === 'GR')
  const expected = Array.from({ length: 16 }, (_, index) => index + 1)
  if (published.length !== 16 || expected.some((group) => !published.some(({ Group }) => Number(Group) === group))) {
    throw new Error('TVF lig grup yapısı değişti. Statü ve kontenjanlar kontrol edilmeli.')
  }
  const groups = []
  for (const group of expected) {
    const { selectedType, selectedTypeValue } = session.state.data
    const state = selectedType === 'GR' && group === Number(selectedTypeValue) ? session.state : await session.get('GR', group)
    groups.push(readGroup(state, group))
  }
  const firstLeague = await leagueSession(firstLeagueUrl)
  const firstGroups = unwrap(firstLeague.state.data.Types)
  if (!firstGroups.length) throw new Error('Kadınlar 1. Lig grup listesi boş.')
  const firstLeagueTeams = []
  for (const { GroupType: type, Group: group } of firstGroups) {
    const { selectedType, selectedTypeValue } = firstLeague.state.data
    const state = type === selectedType && group === selectedTypeValue ? firstLeague.state : await firstLeague.get(type, group)
    firstLeagueTeams.push(...readGroup(state, group, type).teams.map(({ id, name }) => ({ id, name })))
  }
  return { season, fetchedAt: new Date().toISOString(), groups, firstLeagueTeams }
}
