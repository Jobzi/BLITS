import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { io as connect } from 'socket.io-client'
import { solve } from '../game.ts'
import { createGameServer } from '../server.ts'

async function room(t, mode, size) {
  const { http, io } = await createGameServer(true)
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? 'chrome' })
  const clients = []
  t.after(async () => {
    for (const client of clients) client.close()
    await browser.close()
    await io.close()
  })
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${http.address().port}`
  const page = await browser.newPage({ hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  page.setDefaultTimeout(6000)
  const host = connect(url)
  clients.push(host)
  host.emit('request', { type: 'create', name: 'Luna', length: 10, mode, solo: false })
  const [{ code }] = await once(host, 'state')
  await page.goto(`${url}/?sala=${code}`)
  await page.locator('[name=name]').fill('Sol')
  await page.locator('form button').click()
  await page.locator('.code').waitFor()
  for (let i = 3; i <= size; i++) {
    const player = connect(url)
    clients.push(player)
    player.emit('request', { type: 'join', code, name: `Jugador ${i}` })
    await once(player, 'state')
  }
  host.emit('request', { type: 'start' })
  return { page, host }
}

test('eight players can see the entire card and all controls after rotation', { timeout: 20000 }, async t => {
  const { page } = await room(t, 'mixed', 8)
  await page.locator('.play .card').waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.locator('.scores span').count(), 8)
  assert.equal(await page.locator('.choices button:enabled').count(), 5)
  assert.equal(await page.locator('.verbs button').count(), 2)
  const failures = []
  for (const [width, height] of [[390, 844], [844, 390], [667, 375], [568, 320],
    [320, 568], [375, 667], [412, 740], [1280, 720]]) {
    await page.setViewportSize({ width, height })
    const clipped = await page.evaluate(() => {
      const elements = document.querySelectorAll('.card, .progress, .scores, .verbs button, .choices button')
      return Array.from(elements).some(el => {
        const { top, left, right, bottom, width, height } = el.getBoundingClientRect()
        return top < 0 || left < 0 || right > innerWidth || bottom > innerHeight ||
          !width || !height || !el.contains(document.elementFromPoint(left + width / 2, top + height / 2))
      })
    })
    if (clipped) failures.push(`${width}x${height}`)
  }
  assert.deepEqual(failures, [])
})

for (const mode of ['classic', 'survival']) {
  test(`${mode} keeps the final ranking when the winner leaves`, { timeout: 50000 }, async t => {
    const { page, host } = await room(t, mode, mode === 'classic' ? 3 : 2)
    host.on('state', ({ round, turn }) => {
      if (round.phase !== 'play') return
      const { answer, action } = solve(round.card, mode)
      if (mode === 'classic' || round.tried.length) {
        host.emit('request', { type: 'pick', turn, action, piece: answer })
      }
    })
    if (mode === 'survival') {
      for (let i = 0; i < 3; i++) {
        const [state] = await nextPlay(host)
        const { answer } = solve(state.round.card, mode)
        await page.locator(`.play [data-piece]:not([data-piece="${answer}"])`).first().click()
        await page.locator('.result').waitFor()
      }
    }
    const heading = page.locator('.finished main h2')
    await heading.waitFor({ timeout: 36000 })
    assert.equal(await heading.textContent(), '¡Ganó Luna!')
    const ranking = await page.locator('ol').innerText()
    host.close()
    await page.locator(mode === 'classic' ? '[data-do=start]' : 'main [data-do=leave]').waitFor()
    assert.equal(await heading.textContent(), '¡Ganó Luna!')
    assert.equal(await page.locator('ol').innerText(), ranking)
    if (mode === 'classic') {
      await page.locator('[data-do=start]').click()
      await page.locator('.play').waitFor()
      assert.deepEqual(await page.locator('.scores b').allTextContents(), ['0', '0'])
    }
  })
}

async function nextPlay(client) {
  let event
  do {
    event = await once(client, 'state')
  } while (event[0].round.phase !== 'play')
  return event
}
