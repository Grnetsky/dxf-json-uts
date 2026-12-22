/**
 * Debug helper: opens a page of the uni-app x Web dev server in headless
 * Chrome and evaluates an async JS expression in it (the real UTS -> JS build).
 *
 * Usage: node tools/cdp-eval.mjs <url> '<expression>'
 *   e.g. node tools/cdp-eval.mjs http://127.0.0.1:5173/#/pages/dxf-test/dxf-test \
 *          "(async () => { const m = await import('/utils/dxf-json/index.uts'); return Object.keys(m).length })()"
 */
import { spawn } from 'child_process'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

const [url, expression] = process.argv.slice(2)
const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const port = 9333
const chrome = spawn(chromePath, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'cdp-'))}`,
  url,
])

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let target
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200)
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
    target = list.find((t) => t.type === 'page')
  } catch {}
}
await sleep(4000) // let the app boot

const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg)
}
const send = (method, params) =>
  new Promise((r) => {
    pending.set(++id, r)
    ws.send(JSON.stringify({ id, method, params }))
  })

const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
if (res.result?.exceptionDetails) {
  console.log('EXCEPTION', JSON.stringify(res.result.exceptionDetails, null, 1).slice(0, 3000))
} else {
  const v = res.result?.result?.value
  console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1))
}
ws.close()
chrome.kill()
process.exit(0)
