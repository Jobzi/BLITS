import '@fontsource/cinzel/latin-900.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-700.css'
import '@fontsource/barlow-condensed/latin-600.css'
import './style.css'
import { figure, lineup } from './figures.ts'
import {
  BookOpen, Check, Copy, Crown, DoorOpen, Hand, Heart, Link, LogIn, LogOut, Maximize, MessageCircle,
  Minimize, Play, Plus, RotateCcw, Trophy, Users, Volume2, VolumeX, X, createElement, createIcons,
  type IconNode,
} from 'lucide'
import { connect } from './client.ts'
import {
  pieces, ids, modes, type Action, type Card, type Length, type Mode,
  type Piece, type Player, type State,
} from './shared.ts'

const app = document.querySelector('main')!
const modal = document.querySelector('dialog')!
const help = document.querySelector<HTMLButtonElement>('#help')!
const sound = document.querySelector<HTMLButtonElement>('#audio')!
const full = document.querySelector<HTMLButtonElement>('#screen')!
const toast = document.querySelector<HTMLElement>('#toast')!
const client = connect({ state: renderState, problem: notify, disconnect: disconnected })
let state: State | undefined
let action: Action = 'grab'
let picked: Piece | undefined
let clockOffset = 0
let toastTimer: number
let audio: AudioContext | undefined
let muted = localStorage.getItem('muted') === 'true'

const icon = (node: IconNode) => createElement(node, { 'aria-hidden': 'true' }).outerHTML
const safe = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const tips: Record<Mode, string> = {
  classic: 'El primer acierto gana la carta. Si fallas, pierdes una.',
  survival: 'Tienes 3 vidas. Pierdes una por fallo o si se agota el tiempo.',
  memory: 'Mira la carta durante 1 segundo. Responde cuando se oculte.',
  mixed: 'Si aparece un planeta, elige «Decir» antes de responder.',
}
const base = import.meta.env.BASE_URL
const invite = () => `${location.origin}${base}?sala=${state!.code}`
const title = document.querySelector<HTMLTemplateElement>('#title')!.innerHTML

function notify(message: string) {
  const box = modal.open ? modal.querySelector<HTMLElement>('[role=status]')! : toast
  toast.textContent = ''
  box.textContent = message
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => box.textContent = '', 3600)
}

function chime(...notes: number[]) {
  if (muted || !audio) return
  const ctx = audio
  notes.forEach((freq, i) => {
    const at = ctx.currentTime + i * .095
    const oscillator = ctx.createOscillator()
    const volume = ctx.createGain()
    oscillator.frequency.value = freq
    volume.gain.setValueAtTime(.001, at)
    volume.gain.exponentialRampToValueAtTime(.085, at + .012)
    volume.gain.exponentialRampToValueAtTime(.001, at + .32)
    oscillator.connect(volume).connect(ctx.destination)
    oscillator.start(at)
    oscillator.stop(at + .34)
  })
}

function soundButton() {
  sound.innerHTML = icon(muted ? VolumeX : Volume2)
  sound.ariaLabel = muted ? 'Activar sonido' : 'Silenciar'
}

function scenery() {
  let seed = 407
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  document.querySelector('#stars')!.innerHTML = Array.from({ length: 45 }, (_, i) =>
    `<i class="${i % 6 ? '' : 'glint'}" style="left:${random()*100}%;top:${random()*80}%;--delay:${-random()*5}s;--size:${1+random()*2}px"></i>`
  ).join('')
}

function home() {
  state = undefined
  picked = undefined
  document.body.className = 'home'
  help.innerHTML = `${icon(BookOpen)} Cómo jugar`
  app.innerHTML = `${title}${lineup()}
    <nav>
      ${client.rooms ? `
      <div class="actions">
        <button class="big gold" data-do="create">${icon(Plus)} Crear sala</button>
        <button class="big steel" data-do="join">${icon(LogIn)} Unirse a sala</button>
      </div>
      <button class="practice" data-do="solo">${icon(Play)} Practicar en solitario</button>` : `
      <div class="actions"><button class="big gold" data-do="solo">${icon(Play)} Jugar en solitario</button></div>`}
    </nav>`
}

function showModal(heading: string, body: string) {
  modal.innerHTML = `<button class="close" aria-label="Cerrar" data-do="close">${icon(X)}</button>
    <h2 id="dialog-title">${heading}</h2>${body}<p class="notice" role="status"></p>`
  modal.showModal()
}

function setup(type: 'join' | 'create' | 'solo', code = '') {
  const solo = type === 'solo'
  const label = type === 'join' ? 'Unirse a sala' : solo ? 'Práctica' : 'Crear sala'
  showModal(label, `<form>
    ${solo ? '' : `<label>Tu nombre<input name="name" required maxlength="24" placeholder="Escribe tu nombre"
      value="${safe(localStorage.getItem('name') ?? '')}" autocomplete="nickname" autofocus></label>`}
    ${type === 'join' ? `<label>Código de sala<input name="code" required maxlength="5" minlength="5"
      autocapitalize="characters" placeholder="ABCDE" value="${safe(code)}" autocomplete="off"></label>` :
    `<fieldset class="modes"><legend>Modo de juego</legend>
      ${Object.entries(modes).map(([key, name]) =>
        `<label><input type="radio" name="mode" value="${key}" ${key === 'classic' ? 'checked' : ''}><span>${name}</span></label>`
      ).join('')}
    </fieldset><p class="tip" aria-live="polite">${tips.classic}</p>
    <fieldset><legend>Cartas por partida</legend>
      ${[10, 30, 60].map(n => `<label><input type="radio" name="length" value="${n}" ${n === (solo ? 10 : 60) ? 'checked' : ''}><span>${n}</span></label>`).join('')}
    </fieldset>`}
    <button class="big gold">${icon(type === 'join' ? DoorOpen : solo ? Play : Users)} ${solo ? 'Empezar' : label}</button>
    ${type === 'create' ? '<small>De 2 a 8 jugadores · Sala privada</small>' : ''}
  </form>`)
  const form = modal.querySelector('form')!
  form.onchange = event => {
    const input = event.target as HTMLInputElement
    if (input.name === 'mode') form.querySelector('.tip')!.textContent = tips[input.value as Mode]
  }
  form.onsubmit = event => {
    event.preventDefault()
    const values = new FormData(form)
    const name = solo ? 'Tú' : String(values.get('name')).trim()
    if (!name) return notify('Escribe un nombre para jugar.')
    if (!solo) localStorage.setItem('name', name)
    if (type === 'join') client.send({ type, name, code: String(values.get('code')).toUpperCase() })
    else client.send({ type: 'create', name, solo, mode: values.get('mode') as Mode, length: Number(values.get('length')) as Length })
  }
}

function rules() {
  showModal('Cómo jugar', `<div class="rules">
    <p>Tienes <strong>un intento y 12 segundos</strong> para responder. Toca la figura o pulsa su número del 1 al 5.</p>
    <div class="guide">${ids.map(id => `<div>${figure(id)}${pieces[id].name}</div>`).join('')}</div>
    <p><strong>1. Busca el color correcto.</strong> Si aparece una figura de su color, tócala antes que los demás.</p>
    <p><strong>2. Si ninguna coincide,</strong> elige la figura que falta y cuyo color tampoco aparece. Con un robot azul y una estrella roja, elige el alien verde.</p>
    <p><strong>Clásico.</strong> Gana quien reúna más cartas. El primer acierto gana la carta y las que otros hayan perdido en esa ronda. Un fallo cuesta una carta si tienes alguna.</p>
    <p><strong>Memoria.</strong> ${tips.memory} Después se aplican las reglas del clásico.</p>
    <p><strong>Supervivencia.</strong> ${tips.survival} Si otro acierta antes, no pierdes nada. Sin vidas pasas a observar. Gana el último en pie o, al terminar el mazo, quien tenga más vidas. Los puntos desempatan.</p>
    <p><strong>¿Coger o decir?</strong> ${tips.mixed} En caso contrario, usa «Coger». No necesitas micrófono.</p>
    <button class="big gold" data-do="close">${icon(Check)} Entendido</button></div>`)
}

function lives(player: Player) {
  if (player.lives === undefined) return ''
  return `<i class="lives" aria-label="${player.lives} vidas">${icon(Heart)} ${player.lives}</i>`
}

function room(s: State) {
  const { round } = s
  const finished = round.phase === 'finished'
  const host = s.host === client.id
  const ready = s.solo || s.players.length >= 2
  const players = finished ? [...round.standings].sort((a, b) =>
    (b.lives ?? 0) - (a.lives ?? 0) || b.score - a.score
  ) : s.players
  const [first, second] = players
  const tied = first.score === second?.score && first.lives === second.lives
  let heading = tied ? '¡Empate!' : `¡Ganó ${safe(first.name)}!`
  if (s.solo) heading = s.mode === 'survival' ? '¡Sobreviviste!' : '¡Fin de la práctica!'
  if (first.lives === 0) heading = s.solo ? 'Sin vidas' : 'Sin supervivientes'
  const rows = players.map((p, i) => `<li>
    <span class="avatar">${finished ? i + 1 : icon(p.id === s.host ? Crown : Users)}</span>
    <span>${safe(p.name)}${!s.solo && p.id === client.id ? ' (tú)' : ''}</span>
    ${finished ? `${lives(p)}<strong>${p.score} pts</strong>` : ''}</li>`).join('')
  app.innerHTML = `<section class="panel room">
    ${finished ? icon(Trophy) : ''}
    <h2>${finished ? heading : 'Sala de espera'}</h2>
    <p>${modes[s.mode]} · ${finished ? s.number : s.length} cartas</p>
    ${finished ? '' : `<button class="code" data-do="code" aria-label="Copiar código"><strong>${s.code}</strong>${icon(Copy)}</button>
      <button class="glass" data-do="link">${icon(Link)} Copiar invitación</button>`}
    <h3>${finished ? 'Puntuación' : `Jugadores · ${players.length} de 8`}</h3>
    <ol>${rows}</ol>
    ${!ready && finished ? '<button class="big gold" data-do="leave">Volver al inicio</button>' :
    host ? `<button class="big gold" data-do="start" ${ready ? '' : 'disabled'}>${icon(finished ? RotateCcw : Play)}
      ${finished ? 'Jugar de nuevo' : ready ? 'Empezar partida' : 'Falta otro jugador'}</button>` :
    `<p>Esperando a que ${safe(players.find(p => p.id === s.host)!.name)} inicie la partida…</p>`}
  </section>`
}

function cardArt(card: Card | null) {
  if (!card) return `<div class="card back" role="img" aria-label="Carta oculta"></div>`
  return `<div class="card">${card.map(({ piece, color }) => figure(piece, color)).join('')}</div>`
}

function scoreboard(players: Player[]) {
  return players.map(p =>
    `<span class="${p.id === client.id ? 'self' : ''} ${p.lives === 0 ? 'out' : ''}">
      <em>${safe(p.name)}</em> ${lives(p)}<b>${p.score}</b></span>`
  ).join('')
}

function play(s: State) {
  const r = s.round
  if (r.phase === 'countdown') {
    app.innerHTML = `<section class="count"><h2>${modes[s.mode]}</h2>
      <strong id="timer"></strong><p>${tips[s.mode]}</p></section>`
    return
  }
  if (r.phase !== 'play' && r.phase !== 'result' && r.phase !== 'memorize') return
  const result = r.phase === 'result'
  const players = result && r.standings ? r.standings : s.players
  const out = s.players.find(p => p.id === client.id)?.lives === 0
  const locked = out || picked || r.phase !== 'play' || r.tried.includes(client.id!)
  let prompt = r.phase === 'memorize' ? '¡Memoriza la carta!' : r.card ? '¿Qué figura es?' : '¿Qué figura recuerdas?'
  if (out) prompt = 'Sin vidas · Estás observando'
  if (result) {
    const name = players.find(p => p.id === r.winner)?.name
    const who = r.winner === client.id ? '¡Acertaste!' : r.winner ? safe(name ?? 'Acierto') : picked ? 'Fallaste' : 'Sin aciertos'
    prompt = `${who}${r.winner ? ` +${r.points}` : ''} · ${r.action === 'say' ? 'Decir' : 'Coger'} ${pieces[r.answer].name.toLowerCase()}`
  }
  app.innerHTML = `<section class="board">
    <div class="progress"><small>${modes[s.mode]}</small> Carta ${s.number} / ${s.length} <span id="timer"></span></div>
    <div class="scores">${scoreboard(players)}</div>
    ${cardArt(r.card)}
    <h2 aria-live="polite">${prompt}</h2>
    ${s.mode !== 'mixed' || result ? '' : `<div class="verbs">
      <button data-do="grab" aria-pressed="${action === 'grab'}">${icon(Hand)} Coger</button>
      <button data-do="say" aria-pressed="${action === 'say'}">${icon(MessageCircle)} Decir</button></div>`}
    <div class="choices">${ids.map((id, i) => `<button data-piece="${id}" ${locked ? 'disabled' : ''}
      class="${result && r.answer === id ? 'right' : picked === id ? 'chosen' : ''}">
      ${figure(id)}<span><kbd>${i+1}</kbd>${pieces[id].name}</span></button>`).join('')}
    </div></section>`
  const card = app.querySelector<HTMLElement>('.card')!
  card.onpointermove = event => {
    if (event.pointerType !== 'mouse') return
    const position = .65 * event.offsetX / card.clientWidth + .35 * event.offsetY / card.clientHeight
    card.style.setProperty('--reflection', `${90 - 80 * position}%`)
  }
  card.onpointerleave = () => card.style.removeProperty('--reflection')
}

function tick() {
  const el = document.getElementById('timer')
  if (!el || !state) return
  const n = Math.max(0, Math.ceil((state.deadline - Date.now() - clockOffset) / 1000))
  const phase = state.round.phase
  const label = phase === 'countdown' ? String(n || '¡Ya!') : phase === 'result' ? '✓' : `${n} s`
  if (el.textContent !== label) el.textContent = label
}

function pick(piece: Piece) {
  if (!state || state.round.phase !== 'play' || picked || modal.open) return
  if (state.players.find(p => p.id === client.id)?.lives === 0) return
  picked = piece
  document.querySelectorAll<HTMLButtonElement>('[data-piece]').forEach(button => {
    button.disabled = true
    if (button.dataset.piece === piece) button.classList.add('chosen')
  })
  client.send({ type: 'pick', turn: state.turn, piece, action })
}

function renderState(next: State, time: number) {
  const phase = next.round.phase
  const changed = state?.round.phase !== phase || state.turn !== next.turn
  clockOffset = time - Date.now()
  if (changed && phase !== 'result') {
    action = 'grab'
    picked = undefined
  }
  if (!state) {
    modal.close()
    if (!next.solo) history.replaceState(null, '', `${base}?sala=${next.code}`)
    help.innerHTML = `${icon(LogOut)} Salir`
  }
  state = next
  document.body.className = phase
  if (!changed && next.round.phase === 'play') {
    // Keep the card and click targets still when a rival misses.
    app.querySelector('.scores')!.innerHTML = scoreboard(next.players)
    if (next.round.tried.includes(client.id!)) {
      const me = next.players.find(p => p.id === client.id)!
      app.querySelector('h2')!.textContent = me.lives === 0 ? 'Sin vidas · Estás observando' :
        next.mode === 'survival' ? 'Perdiste una vida. Espera a los demás…' : 'Fallaste. Espera a los demás…'
    }
    return
  }
  if (phase === 'lobby' || phase === 'finished') room(next)
  else play(next)
  tick()
  if (!changed) return
  if (phase === 'memorize') chime(880, 1108)
  if (phase === 'play') chime(554, 830)
  if (next.round.phase === 'result') {
    if (next.round.winner === client.id) chime(659, 830, 988)
    else if (picked) chime(290, 207)
  }
  if (phase === 'finished') chime(523, 659, 784, 1046)
}

function disconnected() {
  if (!state) return
  modal.close()
  history.replaceState(null, '', base)
  home()
  notify('Conexión perdida. Vuelve a entrar cuando la sala esté disponible.')
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify('Copiado al portapapeles')
  } catch {
    showModal('Invitación', `<label>Copia y comparte<input readonly value="${safe(text)}"></label>`)
    modal.querySelector('input')!.select()
  }
}

createIcons({ icons: { BookOpen, Maximize }, nameAttr: 'data-icon' })
soundButton()
sound.onclick = () => {
  muted = !muted
  localStorage.setItem('muted', String(muted))
  soundButton()
}
full.hidden = !document.fullscreenEnabled
full.onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
document.onfullscreenchange = () => {
  full.innerHTML = icon(document.fullscreenElement ? Minimize : Maximize)
  full.ariaLabel = document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa'
}
help.onclick = () => {
  if (!state) return rules()
  showModal(state.solo ? '¿Salir de la práctica?' : '¿Salir de la sala?', `<p>Perderás tu puntuación en esta partida.</p>
    <button class="big gold" data-do="leave">Salir al inicio</button>
    <button class="practice" data-do="close">Cancelar</button>`)
}
document.addEventListener('click', event => {
  const button = (event.target as Element).closest('button')
  if (!button) return
  if (!muted && window.AudioContext) {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    chime(493)
  }
  if (button.dataset.piece) return pick(button.dataset.piece as Piece)
  const cmd = button.dataset.do
  switch (cmd) {
    case 'close': modal.close(); break
    case 'solo': case 'create': case 'join': setup(cmd); break
    case 'code': void copy(state!.code); break
    case 'link': void copy(invite()); break
    case 'start': client.send({ type: 'start' }); break
    case 'leave':
      client.send({ type: 'leave' })
      modal.close()
      history.replaceState(null, '', base)
      home()
      break
    case 'grab': case 'say':
      if (state?.round.phase !== 'play' || picked) break
      action = cmd
      document.querySelectorAll<HTMLButtonElement>('.verbs button').forEach(b => b.ariaPressed = String(b === button))
      break
  }
})
document.addEventListener('keydown', e => {
  if (!e.repeat && !e.altKey && !e.metaKey && !e.ctrlKey && /^[1-5]$/.test(e.key)) pick(ids[Number(e.key)-1])
})
scenery()
home()
const code = new URLSearchParams(location.search).get('sala')
if (code && client.rooms) setup('join', code.slice(0, 5))
window.setInterval(tick, 120)
