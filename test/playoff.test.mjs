import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createProjection, final, route, selectedTeams, semi } from '../public/playoff.mjs'
import { applyEligibility } from '../src/eligibility.mjs'

const snapshot = applyEligibility(JSON.parse(readFileSync(new URL('../data/initial.json', import.meta.url), 'utf8')))
const quarter = createProjection(snapshot)

test('each stage uses every qualifying slot once', () => {
  for (const [groups, groupCount] of [[quarter, 8], [semi, 4], [final, 2]]) {
    const slots = Object.values(groups).flat()
    assert.equal(slots.length, groupCount * 4)
    assert.equal(new Set(slots.map(({ group, rank }) => `${group}-${rank}`)).size, groupCount * 4)
  }
  assert.equal(new Set(Object.values(quarter).flat().map(({ team }) => team.id)).size, 32)
})

test('first-league clubs transfer their places to the next eligible teams', () => {
  assert.equal(quarter.F.find(({ group, rank }) => group === 3 && rank === 2).team.name, 'İSTANBUL ANKA')
  assert.equal(quarter.D.find(({ group, rank }) => group === 12 && rank === 2).team.name, 'ENGLISH TIME SPOR')
})

test('Rota quarter-final and final scenarios follow the official tables', () => {
  assert.deepEqual(quarter.F.map(({ team }) => team.name), ['ROTA KOLEJİ', 'ANKARA DSİ', 'İSTANBUL ANKA', 'NOVA SPOR'])
  assert.equal(createProjection(snapshot, 2).C.find(({ group, rank }) => group === 6 && rank === 2).team.id, '2901')
  assert.deepEqual([1, 2].map((rank) => route(semi, 'F', rank)), ['B', 'C'])
  assert.deepEqual([1, 2].map((rank) => route(semi, 'C', rank)), ['C', 'B'])
  assert.deepEqual([1, 2].map((rank) => route(final, 'B', rank)), ['B', 'A'])
  assert.deepEqual([1, 2].map((rank) => route(final, 'C', rank)), ['A', 'B'])
  const simulatedSemi = { B: selectedTeams(semi.B, quarter, { F: { 1: 0 } }) }
  assert.equal(selectedTeams(final.B, simulatedSemi, { B: { 1: 1 } })[0].team.id, '2901')
})
