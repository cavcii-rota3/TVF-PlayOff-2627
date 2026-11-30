import { normalizedName } from '../public/playoff.mjs'

// TVF uses different team IDs in each league. These clubs appear under
// abbreviated or sponsor-prefixed names in the two 2026–2027 tables.
const aliases = {
  2792: '2677', // Bahçelievler Belediye Spor
  2823: '2680', // Denizli Büyükşehir Belediye Spor
  2912: '2683', // TED Ankara Kolejliler
}

export function applyEligibility({ firstLeagueTeams, ...snapshot }) {
  const names = new Set(firstLeagueTeams.map(({ name }) => normalizedName(name)))
  const firstIds = new Set(firstLeagueTeams.map(({ id }) => id))
  const excludedTeamIds = snapshot.groups.flatMap(({ teams }) => teams
    .filter(({ id, name }) => names.has(normalizedName(name)) || firstIds.has(aliases[id]))
    .map(({ id }) => id))
  return { ...snapshot, excludedTeamIds }
}
