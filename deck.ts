import { type Card, type Piece } from './shared.ts'

const colors = { B: 'planet', G: 'alien', W: 'robot', R: 'rocket', Y: 'star' } as const
type Color = keyof typeof colors
type Pair = `${Color}${Color}`

// Each pair gives the colors of the two pieces in order.
const groups: [Piece, Piece, ...Pair[]][] = [
  ['star', 'planet', 'RG', 'GW', 'YR', 'GR', 'WR', 'WB'],
  ['star', 'alien', 'YW', 'RB', 'RG', 'RW', 'WB', 'BR'],
  ['star', 'robot', 'GR', 'RW', 'GB', 'YB', 'BG', 'RB'],
  ['star', 'rocket', 'GW', 'YG', 'BR', 'BG', 'WG', 'WB'],
  ['planet', 'rocket', 'YW', 'GR', 'GW', 'GY', 'WY', 'BG'],
  ['planet', 'robot', 'GR', 'GY', 'GW', 'BY', 'RY', 'RG'],
  ['robot', 'rocket', 'YG', 'WB', 'GB', 'YR', 'YB', 'BY'],
  ['alien', 'planet', 'GR', 'YR', 'YW', 'RW', 'WY', 'WB'],
  ['alien', 'rocket', 'WB', 'WY', 'GW', 'YW', 'WR', 'BY'],
  ['alien', 'robot', 'YW', 'BY', 'BR', 'GR', 'YR', 'RB'],
]

export const deck: readonly Card[] = groups.flatMap(([first, second, ...pairs]) =>
  pairs.map((pair): Card => [
    { piece: first, color: colors[pair[0] as Color] },
    { piece: second, color: colors[pair[1] as Color] },
  ]),
)

export function shuffledDeck() {
  const cards = [...deck]
  const byte = new Uint8Array(1)
  for (let i = cards.length - 1; i > 0; i--) {
    // Accept only complete groups so each of the remaining cards is equally likely.
    const limit = 256 - (256 % (i + 1))
    do crypto.getRandomValues(byte)
    while (byte[0] >= limit)
    const j = byte[0] % (i + 1)
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}
