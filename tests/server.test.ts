import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { type TestContext } from 'node:test'
import { io, type Socket } from 'socket.io-client'
import { solve } from '../game.ts'
import { createGameServer } from '../server.ts'
import type { ClientEvents, Request, ServerEvents, State } from '../shared.ts'

type Client = Socket<ServerEvents, ClientEvents>
const create = { type: 'create', name: 'Ana', solo: false, length: 10, mode: 'mixed' } as const

async function server(t: TestContext) {
  const server = await createGameServer(true)
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  const address = server.http.address()
  assert.ok(address && typeof address !== 'string')
  const clients: Client[] = []
  t.after(async () => {
    for (const client of clients) client.close()
    await server.io.close()
  })
  return () => {
    const client: Client = io(`http://127.0.0.1:${address.port}`, {
      transports: ['websocket'], reconnection: false,
    })
    clients.push(client)
    return client
  }
}

function nextState(client: Client, request?: Request) {
  return new Promise<State & { serverTime: number }>(resolve => {
    client.once('state', (state, serverTime) => resolve({ ...state, serverTime }))
    if (request) client.emit('request', request)
  })
}

async function rejected(client: Client, request: unknown) {
  const problem = new Promise<string>(resolve => client.once('problem', resolve))
  client.emit('request', request as Request)
  assert.ok((await problem).length > 0)
}

test('invalid messages, full rooms and solo games reject entry', { timeout: 5000 }, async t => {
  const connect = await server(t)
  const host = connect()
  await rejected(host, null)
  await rejected(host, { ...create, name: '   ' })
  await rejected(host, { ...create, length: 3 })
  await rejected(host, { ...create, mode: 'other' })
  await rejected(host, { ...create, mode: 'constructor' })
  const { code } = await nextState(host, create)
  await rejected(host, { type: 'start' })
  for (let i = 1; i < 8; i++) {
    const state = await nextState(connect(), { type: 'join', name: `J${i}`, code })
    assert.equal(state.players.length, i + 1)
  }
  const other = connect()
  await rejected(other, { type: 'join', name: 'J8', code })
  const solo = await nextState(other, { ...create, solo: true })
  assert.equal(solo.round.phase, 'countdown')
  assert.notEqual(solo.code, code)
  await rejected(connect(), { type: 'join', name: 'J9', code: solo.code })
})

test('players share one timed round and recover the lobby on departure', { timeout: 12000 }, async t => {
  const connect = await server(t)
  const host = connect()
  const guest = connect()
  const third = connect()
  const lobby = await nextState(host, create)
  assert.match(lobby.code, /^[A-HJKMNP-Z]{5}$/)
  assert.equal(lobby.host, host.id)
  assert.equal(lobby.round.phase, 'lobby')
  const join = { type: 'join', name: 'Beto', code: lobby.code.toLowerCase() } as const
  await Promise.all([nextState(host), nextState(guest, join)])
  await Promise.all([nextState(host), nextState(guest), nextState(third, { ...join, name: 'Celia' })])
  await rejected(guest, { type: 'start' })
  const [countdown] = await Promise.all([nextState(guest), nextState(host, { type: 'start' })])
  assert.equal(countdown.round.phase, 'countdown')
  assert.ok(countdown.deadline - countdown.serverTime > 2900)
  assert.ok(countdown.deadline - countdown.serverTime <= 3000)
  await rejected(connect(), join)
  const [play, other] = await Promise.all([nextState(host), nextState(guest)])
  assert.equal(play.round.phase, 'play')
  assert.equal(play.turn, other.turn)
  assert.deepEqual(play.round, other.round)
  assert.ok(play.deadline - play.serverTime > 11900)
  assert.ok(play.deadline - play.serverTime <= 12000)
  assert.ok(play.round.card)
  const { answer, action } = solve(play.round.card, play.mode)
  const pick = { type: 'pick', piece: answer, action, turn: play.turn } as const
  await rejected(host, { ...pick, piece: 'invalid' })
  const tried = await nextState(host, { ...pick, action: action === 'grab' ? 'say' : 'grab' })
  assert.partialDeepStrictEqual(tried.round, { phase: 'play', tried: [host.id] })
  assert.equal(tried.deadline, play.deadline)
  await rejected(host, pick)
  const result = nextState(host)
  guest.emit('request', pick)
  const won = await result
  assert.partialDeepStrictEqual(won.round, { phase: 'result', winner: guest.id, points: 1 })
  assert.equal(won.players[1].score, 1)
  assert.ok(won.deadline - won.serverTime > 2400)
  assert.ok(won.deadline - won.serverTime <= 2500)
  const next = await nextState(host)
  assert.equal(next.number, 2)
  assert.notEqual(next.turn, play.turn)
  await rejected(guest, pick)
  const transfer = nextState(guest)
  host.disconnect()
  assert.equal((await transfer).host, guest.id)
  const reset = nextState(guest)
  third.emit('request', { type: 'leave' })
  const waiting = await reset
  assert.equal(waiting.round.phase, 'lobby')
  assert.equal(waiting.deadline, 0)
  assert.deepEqual(waiting.players, [{ id: guest.id, name: 'Beto', score: 0 }])
  guest.emit('request', { type: 'leave' })
  await rejected(guest, join)
})

test('memory broadcasts only the preview, then accepts a new turn token', { timeout: 8000 }, async t => {
  const host = (await server(t))()
  await nextState(host, { ...create, mode: 'memory', solo: true })
  const preview = await nextState(host)
  assert.equal(preview.round.phase, 'memorize')
  const { card } = preview.round
  const { answer } = solve(card, 'classic')
  const pick = { type: 'pick', piece: answer, action: 'grab', turn: preview.turn } as const
  await rejected(host, pick)
  const play = await nextState(host)
  assert.deepEqual(play.round, { phase: 'play', card: null, tried: [] })
  assert.notEqual(play.turn, preview.turn)
  await rejected(host, pick)
  const result = await nextState(host, { ...pick, turn: play.turn })
  assert.deepEqual(result.round, { phase: 'result', card, answer, action: 'grab', winner: host.id, points: 1 })
})

test('survival preserves the last player when the host disconnects', { timeout: 9000 }, async t => {
  const connect = await server(t)
  const host = connect()
  const guest = connect()
  const { code } = await nextState(host, { ...create, mode: 'survival' })
  await Promise.all([nextState(host), nextState(guest, { type: 'join', name: 'Beto', code })])
  const [countdown] = await Promise.all([nextState(guest), nextState(host, { type: 'start' })])
  assert.deepEqual(countdown.players.map(p => p.lives), [3, 3])
  const play = await nextState(guest)
  assert.equal(play.round.phase, 'play')
  const result = nextState(guest)
  host.disconnect()
  const standings = [{ id: guest.id, name: 'Beto', score: 0, lives: 3 }]
  assert.partialDeepStrictEqual((await result).round, { phase: 'result', winner: null, standings })
  const finished = await nextState(guest)
  assert.deepEqual(finished.round, { phase: 'finished', standings })
  assert.equal(finished.host, guest.id)
  assert.deepEqual(finished.players, standings)
  assert.equal(finished.deadline, 0)
})
