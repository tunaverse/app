// Drives the app through Chromium's debugging port: node test/smoke.js [path to a packaged Tuna]
const assert = require('node:assert')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..')
const program = process.argv[2]
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tuna-app-'))
const opened = path.join(dir, 'opened')
const debugPort = 9400 + (process.pid % 500)
let checks = 0

const page = `<!doctype html><title>Instance</title><h1 id="hello">instance</h1>
<button id="open" onclick="document.title = String(window.open('https://example.org/linked', '_blank'))">open</button>`

function launch () {
  const args = [`--remote-debugging-port=${debugPort}`, `--user-data-dir=${path.join(dir, 'data')}`]
  const [command, rest] = program ? [program, args] : [require('electron'), [root, ...args]]
  // On Linux a link goes to the first xdg-open on the PATH.
  const env = { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}` }
  return spawn(command, rest, { env, stdio: 'inherit' })
}

function quit (child) {
  return new Promise((resolve) => {
    child.once('exit', resolve)
    child.kill()
  })
}

async function until (what, probe) {
  for (let i = 0; i < 150; i++) {
    const value = await probe().catch(() => null)
    if (value) {
      checks++
      return value
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.fail(`timed out waiting for ${what}`)
}

async function targets () {
  return (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).filter((t) => t.type === 'page')
}

async function evaluate (target, expression) {
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  try {
    await new Promise((resolve, reject) => {
      socket.onopen = resolve
      socket.onerror = reject
    })
    socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
    const reply = await new Promise((resolve) => { socket.onmessage = (event) => resolve(JSON.parse(event.data)) })
    return reply.result.result.value
  } finally {
    socket.close()
  }
}

function pageAt (prefix, expression) {
  return async () => {
    const target = (await targets()).find((t) => t.url.startsWith(prefix))
    return target && (await evaluate(target, expression)) && target
  }
}

async function main () {
  fs.writeFileSync(path.join(dir, 'xdg-open'), `#!/bin/sh\necho "$1" >> "${opened}"\n`, { mode: 0o755 })
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' })
    response.end(page)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const instance = `http://127.0.0.1:${server.address().port}/`
  const settings = () => JSON.parse(fs.readFileSync(path.join(dir, 'data', 'settings.json'), 'utf8'))

  let child = launch()
  try {
    const start = await until('the start page on first launch', pageAt('file:', 'document.getElementById("add") !== null'))
    await evaluate(start, `document.getElementById("url").value = ${JSON.stringify(instance.slice('http://'.length))}; document.getElementById("add").requestSubmit()`)
    const shown = await until('the added instance', pageAt(instance, 'document.getElementById("hello") !== null'))
    assert.deepStrictEqual([settings().instances, settings().current], [[instance], instance])

    await evaluate(shown, 'document.getElementById("open").click()')
    assert.strictEqual(await evaluate(shown, 'document.title'), 'null')
    assert.strictEqual((await targets()).length, 1)
    if (process.platform === 'linux') {
      await until('the link in the default browser', async () => fs.readFileSync(opened, 'utf8') === 'https://example.org/linked\n')
    }

    await quit(child)
    child = launch()
    await until('the instance on the next launch', pageAt(instance, 'document.getElementById("hello") !== null'))

    if (process.platform === 'darwin') {
      for (const [titleBar, overlay] of [['buttons', true], ['full', false]]) {
        await quit(child)
        fs.writeFileSync(path.join(dir, 'data', 'settings.json'), JSON.stringify({ ...settings(), titleBar }))
        child = launch()
        await until(`the instance with the title bar ${titleBar}`, pageAt(instance, `navigator.windowControlsOverlay.visible === ${overlay}`))
      }
    }

    await quit(child)
    await new Promise((resolve) => server.close(resolve))
    child = launch()
    await until('the start page when the instance is down',
      pageAt('file:', `!document.getElementById("failed").hidden && document.getElementById("retry").href === ${JSON.stringify(instance)} && document.querySelector("#instances a").href === ${JSON.stringify(instance)}`))
  } finally {
    await quit(child)
    server.closeAllConnections()
    server.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
  console.log(`${checks} checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
