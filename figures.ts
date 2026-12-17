import crew from './art/crew.svg?raw'
import { ids, pieces, type Piece } from './shared.ts'

const palette = {
  planet: ['#a0ecff', '#288aff', '#2540af', '#112459'],
  alien: ['#defd92', '#80df4b', '#299058', '#125146'],
  robot: ['#fffef2', '#f5f2dc', '#97b1ba', '#466073'],
  rocket: ['#ffc79a', '#ff4037', '#c02533', '#6f1729'],
  star: ['#fff9ae', '#ffdb33', '#ff9414', '#9c481b'],
} satisfies Record<Piece, string[]>

const paints = ids.map(id => {
  const [lit, mid, dark, deep] = palette[id]
  return `<linearGradient id="coat-${id}" x1=".15" y1="0" x2=".85" y2="1">
    <stop stop-color="${lit}"/><stop offset=".23" stop-color="${mid}"/>
    <stop offset=".54" stop-color="${mid}"/><stop offset=".55" stop-color="${dark}"/>
    <stop offset=".9" stop-color="${deep}"/><stop offset="1" stop-color="${mid}"/>
  </linearGradient>`
}).join('')
document.body.insertAdjacentHTML('afterbegin', crew.replace('</defs>', `${paints}</defs>`))

// Inline the moving layers so each figure animates independently of the card artwork.
const animated = new Map(ids.map(id => {
  const model = document.getElementById(`figure-${id}`)!.cloneNode(true) as SVGElement
  model.removeAttribute('id')
  return [id, model.outerHTML]
}))

export function figure(piece: Piece, cardColor?: Piece) {
  const color = cardColor ?? piece
  const [lit, mid, dark, deep] = palette[color]
  return `<svg class="figure" viewBox="0 0 240 240" role="img"
    aria-label="${pieces[piece].name}, color ${pieces[color].color}"
    style="--coat:url(#coat-${color});--lit:${lit};--mid:${mid};--dark:${dark};--deep:${deep}">
    ${cardColor ? `<use href="#figure-${piece}"/>` : animated.get(piece)}
  </svg>`
}

export function lineup() {
  return `<div class="lineup" aria-hidden="true">
    <svg class="orbit" viewBox="0 0 1000 160" fill="none">
      <ellipse cx="500" cy="75" rx="460" ry="65"/>
      <ellipse cx="500" cy="75" rx="446" ry="60" stroke-width="3" stroke-dasharray="2 12"/>
      <ellipse cx="500" cy="75" rx="372" ry="49"/>
      <path d="M60 75H940M500 15V146M255 130L752 20M752 130L255 20" opacity=".5"/>
      <path fill="#ffe5ab" d="M500 129L520 140 500 151 480 140Z"/>
    </svg>
    ${ids.map(id => `<div class="prop ${id}">${figure(id)}</div>`).join('')}
  </div>`
}
