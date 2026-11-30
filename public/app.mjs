import { createProjection, final, route, selectedTeams, semi } from './playoff.mjs'

const rotaId = '2901'
const status = document.querySelector('#status')
const refresh = document.querySelector('#refresh')
const content = document.querySelector('#content')
const rotaSection = document.querySelector('#rota')
const workspace = document.querySelector('#workspace')
const nav = document.querySelector('.stages')
const dateFormat = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' })
const titles = { quarter: 'Çeyrek final', semi: 'Yarı final', final: 'Final', league: 'Puan durumu' }
let snapshot
let projection
let activeView = 'quarter'
let leagueGroup = 6
let rotaRank = 0
let quarterPicks = {}
let semiPicks = {}
let refreshTimer

function element(tag, text, className) {
  const item = document.createElement(tag)
  if (text != null) item.textContent = text
  if (className) item.className = className
  return item
}

function select(label, options, value, onChange) {
  const wrapper = element('label', null, 'control')
  wrapper.append(element('span', label))
  const input = element('select')
  for (const [key, title, disabled] of options) {
    const option = element('option', title)
    option.value = key
    option.disabled = Boolean(disabled)
    input.append(option)
  }
  input.value = value
  input.addEventListener('change', () => onChange(input.value))
  wrapper.append(input)
  return wrapper
}

function renderRota() {
  const rota = snapshot.groups.find(({ number }) => number === 6)?.teams.find(({ id }) => id === rotaId)
  const entry = Object.entries(projection).find(([, slots]) => slots.some(({ team }) => team?.id === rotaId))
  const club = element('div', null, 'club')
  const heading = element('h2', 'Rota Koleji')
  heading.id = 'rota-title'
  club.append(heading)
  if (rota) {
    const stats = element('dl', null, 'club-stats')
    for (const [label, value] of [['Lig sırası', `${rota.rank}.`], ['Galibiyet', rota.wins], ['Puan', rota.points]]) {
      const stat = element('div')
      stat.append(element('dt', label), element('dd', value))
      stats.append(stat)
    }
    club.append(element('p', '6. Grup'), stats)
  } else {
    club.append(element('p', '6. Grup / Takım verisi bulunamadı.'))
  }
  if (rota && !snapshot.excludedTeamIds.includes(rotaId)) {
    club.append(select('Lig senaryosu', [[0, 'Güncel sıralama'], [1, 'Rota 1. bitirirse'], [2, 'Rota 2. bitirirse']], rotaRank, (value) => {
      rotaRank = Number(value)
      quarterPicks = {}
      semiPicks = {}
      render()
      rotaSection.querySelector('select')?.focus()
    }))
  }
  const path = element('div', null, 'path')
  if (entry) {
    const [group, slots] = entry
    const opponents = element('div', null, 'path-step opponents')
    const openGroup = element('button', `${group} Grubu`, 'group-link')
    openGroup.type = 'button'
    openGroup.setAttribute('aria-label', `Çeyrek final ${group} Grubunu göster`)
    openGroup.addEventListener('click', () => {
      setView('quarter')
      workspace.querySelector('.rota-group h3')?.focus()
    })
    const list = element('ul')
    for (const slot of slots.filter(({ team }) => team?.id !== rotaId)) {
      list.append(element('li', slot.team?.name ?? `${slot.group}. Grup ${slot.rank}. kontenjanı`))
    }
    opponents.append(element('h3', 'Çeyrek final'), openGroup, list)
    const semifinal = element('div', null, 'path-step')
    const finals = element('div', null, 'path-step')
    const semifinalList = element('ul', null, 'route-list')
    const finalList = element('ul', null, 'route-list')
    for (const rank of [1, 2]) {
      const letter = route(semi, group, rank)
      const semifinalRow = element('li')
      semifinalRow.append(element('span', `Çeyrekte ${rank}. sıra`), element('strong', `${letter} Grubu`))
      semifinalList.append(semifinalRow)
      const finalRow = element('li')
      finalRow.append(element('strong', `Yarı final ${letter} Grubu`), element('span', `1. sıra → ${route(final, letter, 1)}  /  2. sıra → ${route(final, letter, 2)}`))
      finalList.append(finalRow)
    }
    semifinal.append(element('h3', 'Yarı final'), semifinalList)
    finals.append(element('h3', 'Final'), finalList)
    path.append(opponents, semifinal, finals)
  } else {
    path.append(element('p', 'Rota Koleji için bu puan durumunda çeyrek final kontenjanı görünmüyor.'))
  }
  rotaSection.replaceChildren(club, path)
}

function groupCard(letter, slots, choices, candidates = () => []) {
  const card = element('article', null, 'group-card')
  if (slots.some(({ team }) => team?.id === rotaId)) card.classList.add('rota-group')
  const header = element('header')
  const title = element('h3', `${letter} Grubu`)
  title.tabIndex = -1
  header.append(title)
  if (card.classList.contains('rota-group')) header.append(element('span', 'Rota Koleji'))
  card.append(header)
  const list = element('ul', null, 'teams')
  const sourceLabel = ({ quarter: 'Lig', semi: 'Çeyrek final', final: 'Yarı final' })[activeView]
  const slotLabel = ({ group, rank }) => `${group}${activeView === 'quarter' ? '.' : ''} Grubu · ${rank}. ${activeView === 'quarter' ? 'kontenjan' : 'sıra'}`
  for (const slot of slots) {
    const row = element('li', null, slot.team?.id === rotaId ? 'rota-team' : '')
    row.append(element('strong', slot.team?.name ?? slotLabel(slot)))
    if (slot.team) {
      const transferred = activeView === 'quarter' && slot.team.rank !== slot.rank
      const detail = transferred ? ` / TVF sırası ${slot.team.rank}` : ''
      row.append(element('small', `${sourceLabel} ${slotLabel(slot)}${detail}`))
    } else {
      const options = candidates(slot)
      if (options.length) {
        const details = element('details', null, 'candidates')
        details.append(element('summary', `${options.length} aday takım`))
        const names = element('ul')
        for (const team of options) names.append(element('li', team.name))
        details.append(names)
        row.append(details)
      }
    }
    list.append(row)
  }
  card.append(list)

  if (choices && slots.some(({ team }) => team)) {
    const controls = element('div', null, 'group-controls')
    const values = choices[letter] ?? {}
    for (const rank of [1, 2]) {
      const otherRank = 3 - rank
      const options = slots.flatMap(({ team }, index) => team ? [[index, team.name, values[otherRank] === index]] : [])
      const control = select(`${rank}. sıra`, [['', 'Takım seç'], ...options], values[rank] ?? '', (value) => {
        choices[letter] = { ...values, [rank]: value === '' ? undefined : Number(value) }
        if (activeView === 'quarter') {
          for (const [semiLetter, semiSlots] of Object.entries(semi)) {
            const index = semiSlots.findIndex((slot) => slot.group === letter && slot.rank === rank)
            if (index === -1) continue
            // The affected place now represents a different team.
            for (const selectedRank of [1, 2]) {
              if (semiPicks[semiLetter]?.[selectedRank] === index) delete semiPicks[semiLetter][selectedRank]
            }
          }
        }
        renderView()
        workspace.querySelector(`[data-pick="${letter}${rank}"]`)?.focus()
      })
      control.querySelector('select').dataset.pick = `${letter}${rank}`
      controls.append(control)
    }
    card.append(controls)
  }
  const matches = element('details', null, 'matches')
  matches.append(element('summary', '6 grup maçı'))
  const fixtures = element('ul')
  slots.forEach((home, index) => {
    for (const away of slots.slice(index + 1)) {
      const match = element('li')
      match.append(element('span', home.team?.name ?? slotLabel(home)), element('span', '–'), element('span', away.team?.name ?? slotLabel(away)))
      fixtures.append(match)
    }
  })
  matches.append(fixtures)
  card.append(matches)
  return card
}

function selectedTeamsForSemi() {
  return Object.fromEntries(Object.entries(semi).map(([letter, slots]) => [letter, selectedTeams(slots, projection, quarterPicks)]))
}

function quarterCandidates({ group, rank }) {
  const other = quarterPicks[group]?.[3 - rank]
  return projection[group].flatMap(({ team }, index) => team && index !== other ? [team] : [])
}

function semiCandidates({ group, rank }, semiTeams) {
  const other = semiPicks[group]?.[3 - rank]
  const teams = semiTeams[group].flatMap((slot, index) => {
    if (index === other) return []
    return slot.team ? [slot.team] : quarterCandidates(slot)
  })
  return [...new Map(teams.map((team) => [team.id, team])).values()]
}

function renderStandings() {
  const wrapper = element('div', null, 'standings')
  wrapper.append(select('Lig grubu', snapshot.groups.map(({ number }) => [number, `${number}. Grup`]), leagueGroup, (value) => {
    leagueGroup = Number(value)
    renderView()
    workspace.querySelector('select')?.focus()
  }))
  const region = element('div', null, 'table-scroll')
  region.tabIndex = 0
  region.setAttribute('role', 'region')
  region.setAttribute('aria-label', `${leagueGroup}. Grup puan tablosu`)
  const table = element('table')
  const head = element('thead')
  const headers = element('tr')
  for (const label of ['Sıra', 'Takım', 'O', 'G', 'M', 'Set', 'Puan']) {
    const cell = element('th', label)
    cell.scope = 'col'
    headers.append(cell)
  }
  head.append(headers)
  const body = element('tbody')
  for (const team of snapshot.groups.find(({ number }) => number === leagueGroup).teams) {
    const row = element('tr', null, team.id === rotaId ? 'rota-team' : '')
    const teamName = element('th', team.name)
    teamName.scope = 'row'
    if (snapshot.excludedTeamIds.includes(team.id)) teamName.append(element('small', '1. Lig’de takımı var · Madde 2.8'))
    row.append(element('td', team.rank), teamName)
    for (const value of [team.played, team.wins, team.losses, `${team.setsWon}–${team.setsLost}`, team.points]) row.append(element('td', value))
    body.append(row)
  }
  table.append(head, body)
  region.append(table)
  wrapper.append(region)
  return wrapper
}

function renderView() {
  const heading = element('h2', titles[activeView])
  heading.id = 'view-title'
  const descriptions = {
    quarter: '8 grup / İlk iki takım yarı finale çıkar. Yarı final senaryosu için grup sıralarını seçin.',
    semi: '4 grup / İlk iki takım finale çıkar. Takımlar çeyrek final seçimlerinizle belirlenir.',
    final: '2 grup / Her grubun ilk iki takımı 1. Lig’e yükselir. Takımlar yarı final seçimlerinizle belirlenir.',
    league: 'TVF’nin yayımladığı lig sıralaması. O: Oynanan, G: Galibiyet, M: Mağlubiyet.',
  }
  const groups = element('div', null, 'groups')
  if (activeView === 'league') {
    workspace.replaceChildren(heading, element('p', descriptions[activeView], 'description'), renderStandings())
    return
  }
  const semiTeams = selectedTeamsForSemi()
  const stages = { quarter: projection, semi: semiTeams,
    final: Object.fromEntries(Object.entries(final).map(([letter, slots]) => [letter, selectedTeams(slots, semiTeams, semiPicks)])) }
  const choices = { quarter: quarterPicks, semi: semiPicks }
  const candidates = { semi: quarterCandidates, final: (slot) => semiCandidates(slot, semiTeams) }
  for (const [letter, slots] of Object.entries(stages[activeView])) groups.append(groupCard(letter, slots, choices[activeView], candidates[activeView]))
  workspace.replaceChildren(heading, element('p', descriptions[activeView], 'description'), groups)
}

function render() {
  projection = createProjection(snapshot, rotaRank)
  renderRota()
  renderView()
}

function setView(view) {
  activeView = view
  for (const item of nav.querySelectorAll('button')) item.setAttribute('aria-pressed', String(item.dataset.view === view))
  renderView()
}

nav.addEventListener('click', ({ target }) => {
  const button = target.closest('[data-view]')
  if (button) setView(button.dataset.view)
})

async function load(manual = false) {
  clearTimeout(refreshTimer)
  if (manual) status.textContent = 'TVF puan durumu yenileniyor…'
  refresh.disabled = true
  try {
    const response = await fetch(manual ? '/api/refresh' : '/api/standings', { method: manual ? 'POST' : 'GET' })
    const data = await response.json()
    if (!data.snapshot) throw new Error('TVF puan durumu alınamadı. Yeniden deneyebilirsiniz.')
    if (snapshot?.fetchedAt !== data.snapshot.fetchedAt) {
      // A ranking change can give a previously selected group slot to another club.
      const teamIds = (groups) => Object.values(groups).flatMap((slots) => slots.map(({ team }) => team?.id))
      if (snapshot && JSON.stringify(teamIds(createProjection(data.snapshot, rotaRank))) !== JSON.stringify(teamIds(projection))) {
        quarterPicks = {}
        semiPicks = {}
      }
      snapshot = data.snapshot
      content.hidden = false
      render()
    }
    const stamp = dateFormat.format(new Date(snapshot.fetchedAt))
    status.textContent = data.refreshing ? `Yenileniyor · Son veri ${stamp}`
      : data.refreshError ? `TVF’ye ulaşılamadı · Son veri ${stamp}` : `TVF verisi · ${stamp}`
    if (data.refreshing) refreshTimer = setTimeout(() => load(), 2500)
    refresh.disabled = data.refreshing
    if (!data.refreshing && data.retryAfter > 0) {
      refresh.disabled = true
      refreshTimer = setTimeout(() => { refresh.disabled = false }, data.retryAfter * 1000)
    }
  } catch (error) {
    status.textContent = snapshot ? `Yenileme başarısız · Son veri ${dateFormat.format(new Date(snapshot.fetchedAt))}`
      : 'Puan durumu yüklenemedi. Veriyi yenileyerek tekrar deneyin.'
    refresh.disabled = false
  }
}

refresh.addEventListener('click', () => load(true))
load()
