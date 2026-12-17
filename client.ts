import { io, type Socket } from 'socket.io-client'
import { Game } from './game.ts'
import type { ClientEvents, Request, ServerEvents } from './shared.ts'

export function connect(events: ServerEvents & { disconnect: () => void }) {
  const server = import.meta.env.VITE_GAME_SERVER_URL
  if (import.meta.env.MODE === 'pages' && !server) return localPractice(events)

  const socket: Socket<ServerEvents, ClientEvents> = server ? io(server, { transports: ['websocket'] }) : io()
  socket.on('state', events.state)
  socket.on('problem', events.problem)
  socket.on('disconnect', events.disconnect)
  return {
    rooms: true,
    get id() { return socket.id },
    send(request: Request) {
      if (!socket.connected) return events.problem('Sin conexión al servidor. Inténtalo de nuevo.')
      socket.emit('request', request)
    },
  }
}

function localPractice(events: ServerEvents) {
  const id = 'solo'
  let game: Game | undefined
  let timer: number | undefined

  function publish() {
    window.clearTimeout(timer)
    if (!game) return
    // The UI compares consecutive snapshots, while Game mutates its own state.
    events.state(structuredClone(game.state), Date.now())
    if (game.state.deadline) {
      timer = window.setTimeout(() => {
        game?.advance()
        publish()
      }, game.state.deadline - Date.now())
    }
  }

  return {
    rooms: false,
    id,
    send(request: Request) {
      if (request.type === 'leave') {
        game = undefined
      } else if (request.type === 'create' && request.solo) {
        game = new Game('', id, request)
      } else if (game && (request.type === 'start' || request.type === 'pick')) {
        const error = request.type === 'pick' ? game.pick(id, request) : game.start(id)
        if (error) return events.problem(error)
      } else {
        return events.problem('Las salas requieren un servidor multijugador.')
      }
      publish()
    },
  }
}
