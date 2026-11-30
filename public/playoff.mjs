const rankPairs = (rows) => rows.map(([group, rank]) => ({ group, rank }))

export const quarter = Object.fromEntries([... 'ABCDEFGH'].map((letter, index) => [letter, rankPairs([
  [index + 1, 1], [16 - index, 1], [8 - index, 2], [9 + index, 2],
])]))

export const semi = {
  A: rankPairs([['A', 1], ['E', 1], ['D', 2], ['H', 2]]),
  B: rankPairs([['B', 1], ['F', 1], ['C', 2], ['G', 2]]),
  C: rankPairs([['C', 1], ['G', 1], ['B', 2], ['F', 2]]),
  D: rankPairs([['D', 1], ['H', 1], ['A', 2], ['E', 2]]),
}

export const final = {
  A: rankPairs([['A', 1], ['C', 1], ['B', 2], ['D', 2]]),
  B: rankPairs([['B', 1], ['D', 1], ['A', 2], ['C', 2]]),
}

export function route(stage, group, rank) {
  return Object.keys(stage).find((letter) => stage[letter].some((slot) => slot.group === group && slot.rank === rank))
}

export function normalizedName(name) {
  return name.toLocaleUpperCase('tr-TR').replace(/İ/g, 'I').normalize('NFD')
    .replace(/\p{Mark}/gu, '').replace(/[^A-Z0-9]+/g, ' ').trim()
}

export function createProjection(snapshot, rotaRank = 0) {
  const ineligible = new Set(snapshot.excludedTeamIds)
  const groups = Object.fromEntries(snapshot.groups.map(({ number, teams }) => [number, teams
    .filter(({ id }) => !ineligible.has(id)).map((team) => ({ ...team, leagueGroup: number }))]))
  const rotaIndex = groups[6]?.findIndex(({ id }) => id === '2901') ?? -1
  if (rotaRank && rotaIndex >= 0) {
    const [rota] = groups[6].splice(rotaIndex, 1)
    groups[6].splice(rotaRank - 1, 0, rota)
  }
  return Object.fromEntries(Object.entries(quarter).map(([letter, slots]) => [letter, slots.map((slot) => ({
    ...slot, team: groups[slot.group]?.[slot.rank - 1] ?? null,
  }))]))
}

export function selectedTeams(slots, source, selections) {
  return slots.map((slot) => ({ ...slot, team: source[slot.group]?.[selections[slot.group]?.[slot.rank]]?.team ?? null }))
}
