import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { deck } from '../deck.ts'
import { Game, solve } from '../game.ts'
import { ids, type Length, type Mode, type Request, type State } from '../shared.ts'

test('the 60 pictures give six cards per pair and a single answer per card', () => {
  assert.equal(deck.length, 60)
  assert.equal(new Set(deck.map(card => JSON.stringify(card))).size, 60)
  for (const id of ids) {
    const containing = deck.filter(card => card.some(c => c.piece === id))
    for (const other of ids.filter(piece => piece !== id)) {
      assert.equal(containing.filter(card => card.some(c => c.piece === other)).length, 6)
    }
    assert.equal(deck.filter(card => solve(card, 'classic').answer === id).length, 12)
  }
  for (const card of deck) {
    const matches = card.filter(c => c.piece === c.color).map(c => c.piece)
    const seen = new Set(card.flatMap(c => [c.color, c.piece]))
    const answers = matches.length ? matches : ids.filter(piece => !seen.has(piece))
    assert.equal(answers.length, 1)
    for (const mode of ['classic', 'memory', 'survival'] as const) {
      assert.deepEqual(solve(card, mode), { answer: answers[0], action: 'grab' })
    }
    const action = card.some(c => c.piece === 'planet') ? 'say' : 'grab'
    assert.deepEqual(solve(card, 'mixed'), { answer: answers[0], action })
  }
})

function setup(t: TestContext, mode: Mode = 'mixed', solo = false, length: Length = 60) {
  t.mock.timers.enable({ apis: ['Date'] })
  const game = new Game('ABCDE', 'a', {
    type: 'create', name: 'Ana', mode, length, solo,
  })
  if (!solo) {
    game.join('b', 'Beto')
    game.join('c', 'Celia')
    game.start('a')
  }
  function advance(ms: number) {
    t.mock.timers.tick(ms)
    game.advance()
  }
  return { game, state: game.state, advance }
}

function correct({ round, turn, mode }: State): Extract<Request, { type: 'pick' }> {
  assert.ok(round.phase === 'play' || round.phase === 'memorize')
  assert.ok(round.card)
  const { answer, action } = solve(round.card, mode)
  return { type: 'pick', turn, piece: answer, action }
}

function wrong(state: State): Extract<Request, { type: 'pick' }> {
  const pick = correct(state)
  return { ...pick, piece: pick.piece === 'planet' ? 'rocket' : 'planet' }
}

test('only the first correct player receives the card and actual forfeits', t => {
  const { game, state, advance } = setup(t)
  advance(3000)
  game.pick('a', correct(state))
  advance(2500)
  game.pick('b', correct(state))
  advance(2500)
  const pick = correct(state)
  game.pick('a', wrong(state))
  assert.ok(game.pick('a', pick))
  game.pick('b', { ...pick, action: pick.action === 'say' ? 'grab' : 'say' })
  assert.deepEqual(state.players.map(p => p.score), [0, 0, 0])
  assert.equal(game.pick('c', pick), undefined)
  assert.ok(game.pick('b', pick))
  assert.partialDeepStrictEqual(state.round, { phase: 'result', winner: 'c', points: 3 })
  assert.deepEqual(state.players.map(p => p.score), [0, 0, 3])

  advance(2500)
  assert.ok(game.pick('a', pick))
  const next = correct(state)
  game.pick('a', { ...next, action: next.action === 'say' ? 'grab' : 'say' })
  game.pick('b', next)
  assert.deepEqual(state.players.map(p => p.score), [0, 1, 3])
})

test('timeouts and all missed attempts resolve without a winner', t => {
  const { game, state, advance } = setup(t)
  advance(3000)
  const pick = correct(state)
  t.mock.timers.tick(12000)
  assert.ok(game.pick('a', pick))
  game.advance()
  assert.partialDeepStrictEqual(state.round, { phase: 'result', winner: null, points: 0 })
  advance(2500)
  const next = correct(state)
  for (const player of state.players) {
    game.pick(player.id, { ...next, action: next.action === 'say' ? 'grab' : 'say' })
  }
  assert.partialDeepStrictEqual(state.round, { phase: 'result', winner: null, points: 0 })
  assert.deepEqual(state.players.map(p => p.score), [0, 0, 0])
})

test('solo starts automatically, deals every card once and resets on a host rematch', t => {
  const { game, state, advance } = setup(t, 'mixed', true)
  const cards = new Set<string>()
  const turns = new Set<string>()
  assert.equal(state.round.phase, 'countdown')
  advance(3000)
  for (let number = 1; number <= 60; number++) {
    const { round, turn } = game.state
    assert.equal(round.phase, 'play')
    assert.equal(state.number, number)
    cards.add(JSON.stringify(round.card))
    turns.add(turn)
    game.pick('a', correct(state))
    advance(2500)
  }
  assert.equal(cards.size, 60)
  assert.equal(turns.size, 60)
  assert.equal(game.state.round.phase, 'finished')
  assert.equal(state.deadline, 0)
  assert.equal(state.players[0].score, 60)
  assert.ok(game.start('b'))
  assert.equal(game.start('a'), undefined)
  assert.equal(state.players[0].score, 0)
  advance(3000)
  assert.equal(state.number, 1)
  assert.ok(!turns.has(state.turn))
})

test('the winning host can leave without changing the standings or joining the rematch', t => {
  const { game, state, advance } = setup(t, 'classic', false, 10)
  advance(3000)
  for (let i = 0; i < 10; i++) {
    game.pick('a', correct(state))
    advance(2500)
  }
  game.leave('a')
  assert.equal(state.host, 'b')
  assert.deepEqual(state.players.map(p => p.id), ['b', 'c'])
  assert.deepEqual(state.round, { phase: 'finished', standings: [
    { id: 'a', name: 'Ana', score: 10 },
    { id: 'b', name: 'Beto', score: 0 },
    { id: 'c', name: 'Celia', score: 0 },
  ] })
  assert.equal(game.start('b'), undefined)
  assert.deepEqual(state.round, { phase: 'countdown' })
  assert.deepEqual(state.players.map(p => p.id), ['b', 'c'])
})

test('leaving during the last reveal keeps the result even with one player left', t => {
  const { game, state, advance } = setup(t, 'classic', false, 10)
  game.leave('c')
  for (let i = 0; i < 10; i++) {
    advance(i === 0 ? 3000 : 2500)
    game.pick('b', correct(state))
  }
  const standings = [
    { id: 'a', name: 'Ana', score: 0 },
    { id: 'b', name: 'Beto', score: 10 },
  ]
  game.leave('b')
  advance(2499)
  assert.partialDeepStrictEqual(state.round, { phase: 'result', winner: 'b', standings })
  advance(1)
  assert.deepEqual(state.round, { phase: 'finished', standings })
  assert.deepEqual(state.players, [standings[0]])
  assert.ok(game.start('a'))
})

test('memory hides the card after one second and opens a separate 12-second turn', t => {
  const { game, state, advance } = setup(t, 'memory')
  advance(3000)
  const { round } = state
  assert.equal(round.phase, 'memorize')
  const preview = correct(state)
  assert.equal(state.deadline - Date.now(), 1000)
  advance(999)
  assert.ok(game.pick('a', preview))
  advance(1)
  assert.equal(state.number, 1)
  assert.notEqual(state.turn, preview.turn)
  assert.deepEqual(state.round, { phase: 'play', card: null, tried: [] })
  assert.equal(state.deadline - Date.now(), 12000)
  assert.ok(game.pick('a', preview))
  const pick = { ...preview, turn: state.turn }
  advance(11999)
  assert.deepEqual(state.round, { phase: 'play', card: null, tried: [] })
  t.mock.timers.tick(1)
  assert.ok(game.pick('a', pick))
  game.advance()
  assert.deepEqual(state.round, {
    phase: 'result', card: round.card, answer: pick.piece, action: 'grab', winner: null, points: 0,
  })
})

test('memory transfers forfeited points and starts a fresh preview on rematch', t => {
  const { game, state, advance } = setup(t, 'memory', false, 10)
  advance(3000)
  for (let i = 1; i <= 10; i++) {
    assert.equal(state.number, i)
    assert.equal(state.round.phase, 'memorize')
    const preview = correct(state)
    advance(1000)
    const pick = { ...preview, turn: state.turn }
    if (i === 2) {
      game.pick('a', { ...pick, action: 'say' })
      assert.deepEqual(state.round, { phase: 'play', card: null, tried: ['a'] })
      assert.equal(state.players[0].score, 0)
    }
    game.pick(i === 1 ? 'a' : 'b', pick)
    assert.partialDeepStrictEqual(state.round, { phase: 'result', points: i === 2 ? 2 : 1 })
    advance(2500)
  }
  assert.deepEqual(state.round, { phase: 'finished', standings: state.players })
  assert.equal(state.players[1].score, 10)
  assert.equal(game.start('a'), undefined)
  advance(3000)
  assert.equal(state.number, 1)
  assert.equal(state.players[1].score, 0)
  assert.equal(game.state.round.phase, 'memorize')
})

test('survival charges a life once per miss and only charges waiting players at timeout', t => {
  const { game, state, advance } = setup(t, 'survival')
  const lives = () => state.players.map(p => p.lives)
  assert.deepEqual(lives(), [3, 3, 3])
  advance(3000)
  game.pick('a', correct(state))
  advance(2500)
  game.pick('a', wrong(state))
  assert.ok(game.pick('a', correct(state)))
  game.pick('b', correct(state))
  assert.deepEqual(lives(), [2, 3, 3])
  assert.deepEqual(state.players.map(p => p.score), [1, 1, 0])
  assert.partialDeepStrictEqual(state.round, { phase: 'result', winner: 'b', points: 1 })
  advance(2500)
  game.pick('a', wrong(state))
  advance(11999)
  assert.deepEqual(lives(), [1, 3, 3])
  advance(1)
  assert.deepEqual(lives(), [1, 2, 2])
  assert.partialDeepStrictEqual(state.round, { phase: 'result', winner: null, points: 0 })
  advance(2500)
  game.pick('a', wrong(state))
  game.pick('b', correct(state))
  advance(2500)
  assert.ok(game.pick('a', correct(state)))
  game.pick('b', wrong(state))
  game.pick('c', wrong(state))
  assert.deepEqual(lives(), [0, 1, 1])
  assert.partialDeepStrictEqual(state.round, { phase: 'result', winner: null })
  advance(2500)
  game.pick('c', wrong(state))
  assert.deepEqual(lives(), [0, 1, 0])
  advance(2499)
  assert.partialDeepStrictEqual(state.round, { phase: 'result' })
  advance(1)
  const standings = structuredClone(state.players)
  game.leave('b')
  assert.deepEqual(state.round, { phase: 'finished', standings })
  assert.equal(state.deadline, 0)
  assert.equal(game.start('a'), undefined)
  assert.deepEqual(lives(), [3, 3])
  assert.deepEqual(state.players.map(p => p.score), [0, 0])
})

test('survival ends with no survivors after three unanswered cards in solo or multiplayer', async t => {
  for (const solo of [true, false]) {
    await t.test(solo ? 'solo' : 'multiplayer', sub => {
      const { state, advance } = setup(sub, 'survival', solo)
      advance(3000)
      for (let lives = 2; lives >= 0; lives--) {
        advance(12000)
        assert.ok(state.players.every(player => player.lives === lives))
        assert.partialDeepStrictEqual(state.round, { phase: 'result', winner: null })
        advance(2500)
      }
      assert.deepEqual(state.round, { phase: 'finished', standings: state.players })
      assert.equal(state.number, 3)
    })
  }
})

test('survival respects the card limit with all players alive', t => {
  const { game, state, advance } = setup(t, 'survival', false, 10)
  advance(3000)
  for (let i = 0; i < 10; i++) {
    game.pick('a', correct(state))
    advance(2500)
  }
  assert.deepEqual(state.round, { phase: 'finished', standings: state.players })
  assert.equal(state.players[0].score, 10)
  assert.deepEqual(state.players.map(p => p.lives), [3, 3, 3])
})

test('survival resolves a departure mid-round without penalizing the remaining player', t => {
  const { game, state, advance } = setup(t, 'survival')
  advance(3000)
  for (let i = 0; i < 3; i++) {
    game.pick('c', wrong(state))
    game.pick('b', correct(state))
    advance(2500)
  }
  game.leave('a')
  assert.equal(state.host, 'b')
  assert.deepEqual(state.players.map(p => p.lives), [3, 0])
  assert.partialDeepStrictEqual(state.round, { phase: 'result', winner: null })
  advance(2500)
  assert.deepEqual(state.round, { phase: 'finished', standings: state.players })
  assert.equal(state.players[0].score, 3)
})

test('survival locks standings when a departure ends the game during a reveal', t => {
  const { game, state, advance } = setup(t, 'survival')
  advance(3000)
  for (let i = 0; i < 3; i++) {
    game.pick('c', wrong(state))
    game.pick('b', correct(state))
    if (i < 2) advance(2500)
  }
  game.leave('a')
  const standings = [
    { id: 'b', name: 'Beto', score: 3, lives: 3 },
    { id: 'c', name: 'Celia', score: 0, lives: 0 },
  ]
  game.leave('b')
  assert.partialDeepStrictEqual(state.round, { phase: 'result', standings })
  advance(2500)
  assert.deepEqual(state.round, { phase: 'finished', standings })
  assert.equal(state.host, 'c')
  assert.deepEqual(state.players, [standings[1]])
})
