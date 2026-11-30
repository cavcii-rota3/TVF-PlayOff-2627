import { createProjection, final, route, selectedTeams, semi } from './playoff.mjs'

const rotaId = '2901'
const status = document.querySelector('#status')
const refresh = document.querySelector('#refresh')
const content = document.querySelector('#content')
const rotaSection = document.querySelector('#rota')
const routeSection = document.querySelector('#route')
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
const selectedGroups = {}
const shortTeamNames = {
  2772: 'A. H. Tanpınar Ortaokulu',
  2781: 'Lanueva Anadolu Marmara',
  2790: 'Aydın BŞB Spor',
  2793: 'Bahçeşehir Ayvalıkspor',
  2794: 'Bahçeşehir Dalaman Bld.',
  2804: 'Beşiktaş Kabataş Vakfı',
  2810: 'Büyükçekmece Voleybol Ak.',
  2815: 'Çanakkale Onsekiz Mart Üni.',
  2839: 'Eskişehir Şehir Koleji',
  2861: 'Urban Care İstanbul Ateş',
  2863: 'Kahramanmaraş BŞB',
  2880: 'Manisa BŞB Spor',
  2886: 'İnegöl Orhaniye Voleybol',
  2895: 'Okura Mersin İhtisas',
  2897: 'Polat Group Didim Bld.',
  2904: 'Silopi Bld. Sportif Faal.',
  2909: 'Söke Saldos Voleybol',
  2913: 'Media First Tek Metal',
  2917: 'Turgutlu Bld. Kültür Sanat',
}

function element(tag, text, className) {
  const item = document.createElement(tag)
  if (text != null) item.textContent = text
  if (className) item.className = className
  return item
}

function teamLabel(team, fallback) {
  const fullName = team?.name ?? fallback
  const shortName = shortTeamNames[team?.id]
  const label = element('span', null, 'team-name')
  label.title = fullName
  if (shortName) {
    const visible = element('span', shortName)
    visible.setAttribute('aria-hidden', 'true')
    label.append(visible, element('span', fullName, 'sr-only'))
  } else {
    label.textContent = fullName
  }
  return label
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
  const teams = snapshot.groups.find(({ number }) => number === 6)?.teams ?? []
  const rota = teams.find(({ id }) => id === rotaId)
  const club = element('div', null, 'club-summary')
  const header = element('header', null, 'club-header')
  const heading = element('h2', 'Rota Koleji')
  heading.id = 'rota-title'
  header.append(heading, element('span', '6. Grup'))
  club.append(header)

  const table = element('table', null, 'club-table')
  table.append(element('caption', 'Güncel lig sıralaması'))
  const head = table.createTHead().insertRow()
  for (const label of ['Sıra', 'Takım', 'G', 'P']) {
    const cell = element('th', label)
    cell.scope = 'col'
    if (label === 'G') cell.setAttribute('aria-label', 'Galibiyet')
    if (label === 'P') cell.setAttribute('aria-label', 'Puan')
    head.append(cell)
  }
  const body = table.createTBody()
  const featured = teams.slice(0, 3)
  if (rota && rota.rank > 3) featured.push(rota)
  for (const team of featured) {
    const row = body.insertRow()
    const isRota = team.id === rotaId
    if (isRota) row.classList.add('rota-team')
    const name = element('th')
    name.append(teamLabel(isRota ? { ...team, name: 'Rota Koleji' } : team))
    name.scope = 'row'
    row.append(element('td', team.rank), name, element('td', team.wins), element('td', team.points))
  }
  if (featured.length) club.append(table)
  if (!rota) club.append(element('p', 'Rota Koleji’nin lig sırası bulunamadı.', 'rail-note'))
  const standings = element('button', '6. Grup tablosunu aç', 'text-action')
  standings.type = 'button'
  standings.addEventListener('click', () => {
    leagueGroup = 6
    setView('league')
    workspace.querySelector('h2').focus()
  })
  club.append(standings)
  rotaSection.replaceChildren(club)

  if (rota && !snapshot.excludedTeamIds.includes(rotaId)) {
    const scenario = element('div', null, 'scenario-panel')
    scenario.append(select('Lig senaryosu', [[0, 'Güncel sıralama'], [1, 'Rota 1. bitirirse'], [2, 'Rota 2. bitirirse']], rotaRank, (value) => {
      rotaRank = Number(value)
      quarterPicks = {}
      semiPicks = {}
      for (const stage of ['semi', 'final']) delete selectedGroups[stage]
      render()
      rotaSection.querySelector('select')?.focus()
    }))
    rotaSection.append(scenario)
  }
}

function rotaEntry(groups) {
  return Object.entries(groups).find(([, slots]) => slots.some(({ team }) => team?.id === rotaId))
}

function renderRoute() {
  const heading = element('h2', 'Rota’nın play-off yolu')
  heading.id = 'route-title'
  const entry = rotaEntry(projection)
  if (!entry) {
    routeSection.replaceChildren(heading, element('p', 'Bu senaryoda Rota Koleji için çeyrek final kontenjanı görünmüyor.', 'description'))
    return
  }

  const [group, slots] = entry
  const opponents = element('div', null, 'route-opponents')
  const openGroup = element('button', `${group} Grubu`, 'group-link')
  openGroup.type = 'button'
  openGroup.setAttribute('aria-label', `Çeyrek final ${group} Grubunu göster`)
  openGroup.addEventListener('click', () => {
    setView('quarter')
    workspace.querySelector('.rota-group h3')?.focus()
  })
  const list = element('ul')
  for (const slot of slots.filter(({ team }) => team?.id !== rotaId)) {
    const item = element('li')
    item.append(teamLabel(slot.team, `${slot.group}. Grup ${slot.rank}. kontenjanı`))
    list.append(item)
  }
  opponents.append(element('h3', 'Çeyrek final rakipleri'), openGroup, list)

  const table = element('table', null, 'route-table')
  table.append(element('caption', 'Yarı final ve final senaryoları'))
  const head = table.createTHead().insertRow()
  for (const label of ['Çeyrek final sırası', 'Yarı final grubu', 'Yarı finalde 1. olursa', 'Yarı finalde 2. olursa']) {
    const cell = element('th', label)
    cell.scope = 'col'
    head.append(cell)
  }
  const body = table.createTBody()
  for (const rank of [1, 2]) {
    const letter = route(semi, group, rank)
    const row = body.insertRow()
    const rankCell = element('th', `${rank}. sıra`)
    rankCell.scope = 'row'
    row.append(rankCell, element('td', `${letter} Grubu`))
    for (const semiRank of [1, 2]) row.append(element('td', `${route(final, letter, semiRank)} Grubu`, 'final-cell'))
  }
  const matrix = element('div', null, 'route-matrix')
  matrix.append(table)
  const routeBody = element('div', null, 'route-body')
  routeBody.append(opponents, matrix)
  routeSection.replaceChildren(heading, routeBody)
}

function groupCard(letter, slots, choices, candidates = () => [], compact = false) {
  const card = element('article', null, 'group-card')
  if (slots.some(({ team }) => team?.id === rotaId)) card.classList.add('rota-group')
  const header = element('header')
  const title = element('h3', `${letter} Grubu`)
  title.tabIndex = -1
  header.append(title)
  if (card.classList.contains('rota-group')) header.append(element('span', 'Rota Koleji'))
  card.append(header)
  const body = element('div', null, 'group-body')
  const roster = element('div', null, 'group-roster')
  if (!compact) roster.append(element('h4', 'Takımlar', 'detail-title'))
  const list = element('ul', null, 'teams')
  const sourceLabel = ({ quarter: 'Lig', semi: 'Çeyrek final', final: 'Yarı final' })[activeView]
  const slotLabel = ({ group, rank }) => `${group}${activeView === 'quarter' ? '.' : ''} Grubu · ${rank}. ${activeView === 'quarter' ? 'kontenjan' : 'sıra'}`
  for (const slot of slots) {
    const row = element('li', null, slot.team?.id === rotaId ? 'rota-team' : '')
    const name = element('strong')
    name.append(teamLabel(slot.team, slotLabel(slot)))
    row.append(name)
    if (slot.team) {
      const transferred = activeView === 'quarter' && slot.team.rank !== slot.rank
      const detail = transferred ? ` / TVF sırası ${slot.team.rank}` : ''
      const source = `${sourceLabel} ${slotLabel(slot)}${detail}`
      const label = element('small', source)
      label.title = source
      row.append(label)
    } else {
      const options = candidates(slot)
      if (options.length) {
        const details = element('details', null, 'candidates')
        details.append(element('summary', `${options.length} aday takım`))
        const names = element('ul')
        for (const team of options) {
          const item = element('li')
          item.append(teamLabel(team))
          names.append(item)
        }
        details.append(names)
        row.append(details)
      }
    }
    list.append(row)
  }
  roster.append(list)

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
    roster.append(controls)
  }
  const matches = element('details', null, 'matches')
  matches.open = !compact
  matches.append(element('summary', '6 grup maçı'))
  const fixtures = element('ul')
  slots.forEach((home, index) => {
    for (const away of slots.slice(index + 1)) {
      const match = element('li')
      match.append(teamLabel(home.team, slotLabel(home)), element('span', '–'), teamLabel(away.team, slotLabel(away)))
      fixtures.append(match)
    }
  })
  matches.append(fixtures)
  body.append(roster, matches)
  card.append(body)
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
    const teamName = element('th')
    teamName.append(teamLabel(team))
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
  heading.tabIndex = -1
  const descriptions = {
    quarter: '8 grup. Yarı final senaryosu için her gruptaki ilk iki sırayı seçin.',
    semi: 'Her grubun ilk iki takımı finale çıkar. Takımlar çeyrek final seçimlerinizden gelir.',
    final: 'Her grubun ilk iki takımı 1. Lig’e yükselir. Takımlar yarı final seçimlerinizden gelir.',
    league: 'TVF’nin yayımladığı lig sıralaması. O oynanan maçları, G galibiyetleri, M mağlubiyetleri gösterir.',
  }
  const groups = element('div', null, 'groups')
  if (activeView === 'league') {
    workspace.replaceChildren(heading, element('p', descriptions[activeView], 'description'), renderStandings())
    return
  }
  if (activeView === 'quarter') {
    groups.classList.add('quarter-grid')
    for (const [letter, slots] of Object.entries(projection)) {
      groups.append(groupCard(letter, slots, quarterPicks, undefined, true))
    }
    workspace.replaceChildren(heading, element('p', descriptions.quarter, 'description'), groups)
    return
  }
  const semiTeams = selectedTeamsForSemi()
  const stages = { semi: semiTeams,
    final: Object.fromEntries(Object.entries(final).map(([letter, slots]) => [letter, selectedTeams(slots, semiTeams, semiPicks)])) }
  const choices = { semi: semiPicks }
  const candidates = { semi: quarterCandidates, final: (slot) => semiCandidates(slot, semiTeams) }
  const stageGroups = stages[activeView]
  const rotaGroup = rotaEntry(stageGroups)?.[0]
  const selectedGroup = selectedGroups[activeView] ?? rotaGroup ?? Object.keys(stageGroups)[0]
  const picker = element('div', null, 'group-picker')
  picker.setAttribute('role', 'group')
  picker.setAttribute('aria-label', `${titles[activeView]} grup seçimi`)
  for (const letter of [...Object.keys(stageGroups), 'all']) {
    const button = element('button', letter === 'all' ? 'Tüm gruplar' : `${letter} Grubu`)
    button.type = 'button'
    button.dataset.group = letter
    button.setAttribute('aria-pressed', String(selectedGroup === letter))
    if (letter === rotaGroup) {
      button.classList.add('rota-option')
      button.setAttribute('aria-label', `${letter} Grubu, Rota Koleji`)
    }
    button.addEventListener('click', () => {
      selectedGroups[activeView] = letter
      renderView()
      workspace.querySelector(`[data-group="${letter}"]`)?.focus()
    })
    picker.append(button)
  }
  if (selectedGroup === 'all') {
    for (const [letter, slots] of Object.entries(stageGroups)) {
      groups.append(groupCard(letter, slots, choices[activeView], candidates[activeView], true))
    }
  } else {
    groups.classList.add('group-detail')
    groups.append(groupCard(selectedGroup, stageGroups[selectedGroup], choices[activeView], candidates[activeView]))
  }
  workspace.replaceChildren(heading, element('p', descriptions[activeView], 'description'), picker, groups)
}

function render() {
  projection = createProjection(snapshot, rotaRank)
  renderRota()
  renderRoute()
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
