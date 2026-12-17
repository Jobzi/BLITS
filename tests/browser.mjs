import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { createGameServer } from '../server.ts'

const { io, http } = await createGameServer(true)
await new Promise(resolve => http.listen(0, '127.0.0.1', resolve))
const url = `http://127.0.0.1:${http.address().port}`
let browser
const errors = []
const names = ['Planeta', 'Alien', 'Robot', 'Cohete', 'Estrella']
const colors = ['azul', 'verde', 'blanco', 'rojo', 'amarillo']
const art = p => p.locator('.card .figure').evaluateAll(imgs => imgs.map(img => img.getAttribute('aria-label')))

function solve(card) {
  const match = names.findIndex((name, i) => card.includes(`${name}, color ${colors[i]}`))
  const answer = match >= 0 ? match : names.findIndex((name, i) =>
    card.every(item => !item.includes(name) && !item.includes(colors[i])))
  assert(answer >= 0)
  return answer
}

async function page(width, height, name) {
  const p = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
  p.setDefaultTimeout(6500)
  p.on('pageerror', error => errors.push(error.message))
  p.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.url()} ${response.status()}`)
  })
  await p.goto(url)
  await p.locator('nav').waitFor()
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: `preview/${name}.png` })
  assert(await p.locator('.practice').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight))
  return p
}

try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? 'chrome' })
  const host = await page(1440, 900, 'portada')
  const guest = await page(390, 844, 'movil')
  await host.locator('#help').click()
  await host.getByText('Entendido').click()
  await host.getByText('Crear sala').click()
  await host.locator('input[name=name]').fill('Luna')
  await host.locator('form').getByText('10', { exact: true }).click()
  await host.locator('form button').click()
  await host.locator('.code').waitFor()
  await guest.goto(host.url())
  await guest.locator('input[name=name]').fill('Sol')
  await guest.locator('form button').click()
  await host.getByText('Empezar partida').click()
  await Promise.all([host, guest].map(p => p.locator('.card').waitFor()))
  const card = await art(guest)
  assert.deepEqual(card, await art(host))
  const answer = solve(card)
  for (const [p, filename] of [[host, 'partida'], [guest, 'partida-movil']]) {
    assert(await p.locator('.choices').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight))
    await p.screenshot({ path: `preview/${filename}.png` })
  }
  await guest.locator('.choices button').nth((answer + 1) % 5).click()
  await guest.getByText('Fallaste.', { exact: false }).waitFor()
  await host.keyboard.press(String(answer + 1))
  for (const p of [host, guest]) {
    await p.locator('.result .right').waitFor()
    assert((await p.locator('.right').innerText()).includes(names[answer]))
    assert.deepEqual(await p.locator('.scores b').allTextContents(), ['1', '0'])
  }
  await guest.locator('#help').click()
  await guest.getByText('Salir al inicio').click()
  await host.locator('.code').waitFor()
  await host.locator('#help').click()
  await host.getByText('Salir al inicio').click()
  for (const mode of ['Memoria', 'Supervivencia']) {
    await host.getByText('Crear sala').click()
    await host.locator('form').getByText(mode, { exact: true }).click()
    await host.locator('form button').click()
    await host.locator('.code').waitFor()
    await guest.goto(host.url())
    await guest.locator('form button').click()
    await host.getByText('Empezar partida').click()
    if (mode === 'Memoria') {
      await Promise.all([host, guest].map(p => p.locator('.memorize .card').waitFor()))
      const preview = await art(host)
      assert.deepEqual(await art(guest), preview)
      assert.equal(await host.locator('.choices button:disabled').count(), 5)
      await host.keyboard.press('1')
      await Promise.all([host, guest].map(p => p.locator('.play .card.back').waitFor()))
      assert.deepEqual(await art(guest), [])
      await guest.screenshot({ path: 'preview/memoria.png' })
      await guest.locator('.choices button').nth(solve(preview)).click()
      await host.locator('.result .right').waitFor()
      assert.deepEqual(await art(host), preview)
      assert.deepEqual(await host.locator('.scores b').allTextContents(), ['0', '1'])
    } else {
      for (let i = 3; i > 0; i--) {
        await guest.locator('.play .card').waitFor()
        const answer = solve(await art(guest))
        assert.equal(await guest.locator('.self .lives').getAttribute('aria-label'), `${i} vidas`)
        if (i === 3) await guest.screenshot({ path: 'preview/supervivencia.png' })
        await guest.locator('.choices button').nth((answer + 1) % 5).click()
        if (i > 1) {
          await host.locator(`.scores [aria-label="${i-1} vidas"]`).waitFor()
          await host.keyboard.press(String(answer + 1))
        }
        await guest.locator('.result .right').waitFor()
      }
      await host.getByText('¡Ganó Luna!').waitFor()
      await host.getByText('Jugar de nuevo').click()
      await guest.locator('.play .card').waitFor()
      assert.equal(await guest.locator('.scores [aria-label="3 vidas"]').count(), 2)
    }
    for (const p of [host, guest]) {
      await p.locator('#help').click()
      await p.getByText('Salir al inicio').click()
    }
  }
  await guest.close()
  await host.getByText('Practicar en solitario').click()
  await host.getByText('¿Coger o decir?').click()
  await host.locator('form button').click()
  for (let i = 1; i <= 10; i++) {
    await host.locator('.play .card').waitFor()
    const picture = await art(host)
    const action = picture.some(item => item.startsWith('Planeta')) ? 'say' : 'grab'
    await host.locator(`[data-do=${action}]`).click()
    assert.equal(await host.locator(`[data-do=${action}]`).getAttribute('aria-pressed'), 'true')
    await host.locator('.choices button').nth(solve(picture)).click()
    await host.locator('.result .right').waitFor()
    assert.equal(await host.locator('.scores b').innerText(), String(i))
  }
  await host.getByText('10 pts').waitFor()
  await host.getByText('Jugar de nuevo').click()
  await host.locator('.countdown').waitFor()
  assert.deepEqual(errors, [])
  console.log('OK: clásico, memoria, supervivencia, práctica mixta completa y revancha')
} finally {
  await browser?.close()
  await io.close()
}
