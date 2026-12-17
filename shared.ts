export const pieces = {
  planet: { name: 'Planeta', color: 'azul' },
  alien: { name: 'Alien', color: 'verde' },
  robot: { name: 'Robot', color: 'blanco' },
  rocket: { name: 'Cohete', color: 'rojo' },
  star: { name: 'Estrella', color: 'amarillo' },
} as const

export type Piece = keyof typeof pieces
export const ids = Object.keys(pieces) as Piece[]
// A color is identified by the piece that owns it.
export type Card = readonly [{ piece: Piece; color: Piece }, { piece: Piece; color: Piece }]
export type Action = 'grab' | 'say'
export const modes = {
  classic: 'Clásico',
  survival: 'Supervivencia',
  memory: 'Memoria',
  mixed: '¿Coger o decir?',
} as const
export type Mode = keyof typeof modes
export type Length = 10 | 30 | 60
export type Player = { id: string; name: string; score: number; lives?: number }
export type Round =
  | { phase: 'lobby' | 'countdown' }
  | { phase: 'finished'; standings: Player[] }
  | { phase: 'memorize'; card: Card }
  | { phase: 'play'; card: Card | null; tried: string[] }
  | {
      phase: 'result'
      card: Card
      answer: Piece
      action: Action
      winner: string | null
      points: number
      standings?: Player[]
    }

export type State = {
  code: string
  solo: boolean
  host: string
  players: Player[]
  mode: Mode
  length: Length
  number: number
  turn: string
  deadline: number
  round: Round
}
export type Request =
  | { type: 'create'; name: string; solo: boolean; mode: Mode; length: Length }
  | { type: 'join'; name: string; code: string }
  | { type: 'start' | 'leave' }
  | { type: 'pick'; turn: string; piece: Piece; action: Action }

export type ClientEvents = { request: (request: Request) => void }
export type ServerEvents = {
  state: (state: State, serverTime: number) => void
  problem: (message: string) => void
}
