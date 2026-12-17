import { randomInt } from 'node:crypto'
import { createServer } from 'node:http'
import { join } from 'node:path'
import express from 'express'
import { Server } from 'socket.io'
import { Game } from './game.ts'
import { modes, pieces, type ClientEvents, type Mode, type Piece, type Request, type ServerEvents } from './shared.ts'

const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ'
type Room = { game: Game; timer?: NodeJS.Timeout }

function isPiece(value: unknown): value is Piece {
  return typeof value === 'string' && Object.hasOwn(pieces, value)
}

function isMode(value: unknown): value is Mode {
  return typeof value === 'string' && Object.hasOwn(modes, value)
}

function parseRequest(raw: unknown): Request | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'Solicitud inválida.'
  const data = raw as Record<string, unknown>
  const { type, solo, mode, length, turn, piece, action } = data
  if (type === 'start' || type === 'leave') return { type }
  if (type === 'pick') {
    if (typeof turn !== 'string' || !turn || !isPiece(piece) || (action !== 'grab' && action !== 'say')) {
      return 'Respuesta inválida.'
    }
    return { type, turn, piece, action }
  }
  if (type !== 'create' && type !== 'join') return 'Solicitud inválida.'
  const name = typeof data.name === 'string' ? data.name.trim() : ''
  if (!name || name.length > 24 || /\p{Cc}/u.test(name)) {
    return 'Escribe un nombre de hasta 24 caracteres.'
  }
  if (type === 'join') {
    const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : ''
    if (code.length !== 5 || ![...code].every(c => alphabet.includes(c))) {
      return 'Código de sala inválido.'
    }
    return { type, name, code }
  }
  if (typeof solo !== 'boolean' || !isMode(mode) ||
      (length !== 10 && length !== 30 && length !== 60)) {
    return 'Configuración de partida inválida.'
  }
  return { type, name, solo, mode, length }
}

export async function createGameServer(production: boolean) {
  const app = express()
  const http = createServer(app)
  const io = new Server<ClientEvents, ServerEvents>(http)
  const rooms = new Map<string, Room>()

  function publish(room: Room) {
    const { state } = room.game
    clearTimeout(room.timer)
    if (!state.players.length) {
      rooms.delete(state.code)
      return
    }
    io.to(state.code).emit('state', state, Date.now())
    if (state.deadline) {
      room.timer = setTimeout(() => {
        room.game.advance()
        publish(room)
      }, state.deadline - Date.now())
    }
  }

  io.on('connection', socket => {
    let room: Room | undefined
    const problem = (message: string) => socket.emit('problem', message)

    function leave() {
      if (!room) return
      socket.leave(room.game.state.code)
      room.game.leave(socket.id)
      publish(room)
      room = undefined
    }

    socket.on('disconnect', leave)
    socket.on('request', raw => {
      const request = parseRequest(raw)
      if (typeof request === 'string') return problem(request)
      if (request.type === 'leave') return leave()
      if (request.type === 'create' || request.type === 'join') {
        if (room) return problem('Ya estás en una sala.')
        if (request.type === 'create') {
          let code: string
          do {
            code = Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join('')
          } while (rooms.has(code))
          room = { game: new Game(code, socket.id, request) }
          rooms.set(code, room)
        } else {
          const target = rooms.get(request.code)
          if (!target) return problem('No existe esa sala.')
          const error = target.game.join(socket.id, request.name)
          if (error) return problem(error)
          room = target
        }
        socket.join(room.game.state.code)
      } else {
        if (!room) return problem('No estás en una sala.')
        const error = request.type === 'pick'
          ? room.game.pick(socket.id, request)
          : room.game.start(socket.id)
        if (error) return problem(error)
      }
      publish(room)
    })
  })

  if (production) {
    app.use(express.static(join(import.meta.dirname, 'dist')))
  } else {
    const { createServer: createViteServer } = await import('vite')
    const vite = await createViteServer({ server: { middlewareMode: true, hmr: { server: http } } })
    app.use(vite.middlewares)
    http.on('close', () => void vite.close())
  }
  return { http, io }
}

if (import.meta.main) {
  const { http } = await createGameServer(process.argv.includes('--production'))
  const port = Number(process.env.PORT ?? 4173)
  http.listen(port, () => console.log(`Cosmic Rush: http://localhost:${port}`))
}
