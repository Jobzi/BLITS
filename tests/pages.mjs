import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { chromium } from 'playwright'

// Serve exactly the Pages artifact, without the Socket.IO server.
const app = express()
app.use('/BLITS', express.static('dist-pages'))
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = `http://127.0.0.1:${server.address().port}/BLITS/`
let browser
try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? 'chrome' })
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const errors = []
  page.setDefaultTimeout(7000)
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.url())
  })
  page.on('websocket', ws => errors.push(ws.url()))
  await page.goto(url)
  await page.locator('[data-do=solo]').waitFor()
  assert.equal(await page.locator('[data-do=create], [data-do=join]').count(), 0)
  for (const mode of ['classic', 'memory', 'survival', 'mixed']) {
    await page.locator('[data-do=solo]').click()
    await page.locator(`[value="${mode}"] + span`).click()
    await page.locator('form button').click()
    if (mode === 'memory') {
      await page.locator('.memorize .card').waitFor()
      await page.locator('.play .card.back').waitFor()
      assert.equal(await page.locator('.card .figure').count(), 0)
    }
    await page.locator('.play [data-piece=robot]').click()
    await page.locator('.result .right').waitFor()
    assert.equal(await page.locator('.card .figure').count(), 2)
    await page.locator('#help').click()
    await page.locator('[data-do=leave]').click()
    assert.equal(page.url(), url)
  }
  assert.deepEqual(errors, [])
  console.log('OK: four solo modes under /BLITS/ without a game server')
} finally {
  await browser?.close()
  server.close()
}
