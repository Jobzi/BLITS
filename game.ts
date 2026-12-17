import { randomUUID } from 'node:crypto'
import { shuffledDeck } from './deck.ts'
import { ids, type Card, type Mode, type Request, type Round, type State } from './shared.ts'

type Play = Extract<Round, { phase: 'play' }>

export function solve(card: Card, mode: Mode) {
  const match = card.find(({ piece, color }) => piece === color)
  const answer = match?.piece ?? ids.find(id => card.every(c => c.piece !== id && c.color !== id))
  if (!answer) throw new Error('Carta sin solución')
  const say = mode === 'mixed' && card.some(c => c.piece === 'planet')
  return { answer, action: say ? 'say' : 'grab' } as const
}

export class Game {
  readonly state: State
  #cards: Card[] = []
  #forfeits = 0

  constructor(code: string, host: string, options: Extract<Request, { type: 'create' }>) {
    const { name, solo, mode, length } = options
    this.state = {
      code, host, solo, mode, length,
      players: [{ id: host, name, score: 0 }],
      number: 0, turn: '', deadline: 0, round: { phase: 'lobby' },
    }
    if (solo) this.start(host)
  }

  join(id: string, name: string) {
    const { solo, round, players } = this.state
    if (solo) return 'Esta partida es individual.'
    if (round.phase !== 'lobby') return 'La partida ya empezó.'
    if (players.length >= 8) return 'La sala está llena.'
    players.push({ id, name, score: 0 })
  }

  leave(id: string) {
    const state = this.state
    state.players = state.players.filter(player => player.id !== id)
    if (!state.players.length) return
    if (state.host === id) state.host = state.players[0].id
    const { round } = state
    if (round.phase === 'finished' || (round.phase === 'result' && round.standings)) return
    if (state.players.length < 2 && state.mode !== 'survival') {
      state.players[0].score = 0
      state.number = 0
      state.turn = ''
      state.deadline = 0
      state.round = { phase: 'lobby' }
    } else if (round.phase === 'countdown' && this.#survivalOver()) {
      this.#finish()
    } else if (round.phase === 'result' && this.#survivalOver()) {
      round.standings = structuredClone(state.players)
    } else if (round.phase === 'play') {
      round.tried = round.tried.filter(player => player !== id)
      this.#checkPlay(round)
    }
  }

  start(id: string) {
    const state = this.state
    if (id !== state.host) return 'Solo el anfitrión puede iniciar la partida.'
    if (state.round.phase !== 'lobby' && state.round.phase !== 'finished') {
      return 'La partida ya empezó.'
    }
    if (!state.solo && state.players.length < 2) return 'Se necesitan al menos dos jugadores.'
    this.#cards = shuffledDeck()
    for (const player of state.players) {
      player.score = 0
      if (state.mode === 'survival') player.lives = 3
    }
    state.number = 0
    state.turn = ''
    state.round = { phase: 'countdown' }
    state.deadline = Date.now() + 3000
  }

  advance() {
    const state = this.state
    if (Date.now() < state.deadline) return
    switch (state.round.phase) {
      case 'play':
        this.#checkPlay(state.round)
        break
      case 'memorize':
        this.#play(null)
        break
      case 'countdown':
      case 'result':
        if (state.round.phase === 'result' && state.round.standings) {
          return this.#finish(state.round.standings)
        }
        this.#forfeits = 0
        const card = this.#cards[state.number++]
        if (state.mode === 'memory') {
          state.turn = randomUUID()
          state.round = { phase: 'memorize', card }
          state.deadline = Date.now() + 1000
        } else {
          this.#play(card)
        }
    }
  }

  #play(card: Card | null) {
    this.state.turn = randomUUID()
    this.state.round = { phase: 'play', card, tried: [] }
    this.state.deadline = Date.now() + 12000
  }

  pick(id: string, request: Extract<Request, { type: 'pick' }>) {
    const { round, turn, deadline, mode, players, number } = this.state
    if (round.phase !== 'play' || turn !== request.turn || Date.now() >= deadline) {
      return 'Este turno ya terminó.'
    }
    const player = players.find(p => p.id === id)
    if (!player) return 'No estás en esta sala.'
    if (player.lives === 0) return 'Ya no tienes vidas.'
    if (round.tried.includes(id)) return 'Ya respondiste en este turno.'
    const { answer, action } = solve(this.#cards[number - 1], mode)
    if (request.piece === answer && request.action === action) {
      this.#resolve(id)
      return
    }
    round.tried.push(id)
    if (player.lives !== undefined) {
      player.lives--
    } else if (player.score > 0) {
      player.score--
      this.#forfeits++
    }
    this.#checkPlay(round)
  }

  #checkPlay(round: Play) {
    const { players, deadline } = this.state
    const waiting = players.filter(p => p.lives !== 0 && !round.tried.includes(p.id))
    if (Date.now() >= deadline) {
      for (const player of waiting) {
        if (player.lives !== undefined) player.lives--
      }
    } else if (waiting.length && !this.#survivalOver()) {
      return
    }
    this.#resolve(null)
  }

  #survivalOver() {
    const { mode, players, solo } = this.state
    return mode === 'survival' && players.filter(p => p.lives !== 0).length <= (solo ? 0 : 1)
  }

  #finish(standings = structuredClone(this.state.players)) {
    this.state.round = { phase: 'finished', standings }
    this.state.deadline = 0
    this.state.turn = ''
  }

  #resolve(winner: string | null) {
    const state = this.state
    const card = this.#cards[state.number - 1]
    const points = winner ? 1 + this.#forfeits : 0
    const player = state.players.find(p => p.id === winner)
    if (player) player.score += points
    state.round = { phase: 'result', card, ...solve(card, state.mode), winner, points }
    if (state.number === state.length || this.#survivalOver()) {
      state.round.standings = structuredClone(state.players)
    }
    state.deadline = Date.now() + 2500
  }
}
