const { app, BrowserWindow, Menu, session, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const mac = process.platform === 'darwin'
const startPage = path.join(__dirname, 'start', 'start.html')
const startURL = pathToFileURL(startPage).href
const settingsFile = path.join(app.getPath('userData'), 'settings.json')

let settings = { instances: [], current: null, titleBar: 'hidden', bounds: { width: 1200, height: 800 } }
let win = null

function loadSettings () {
  try {
    settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile, 'utf8')) }
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(`${settingsFile}: ${error.message}`)
  }
}

function saveSettings () {
  fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2))
}

function isWeb (url) {
  return URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)
}

function isInstance (url) {
  return URL.canParse(url) && settings.instances.some((instance) => new URL(instance).origin === new URL(url).origin)
}

function showStartPage (failed) {
  const query = { instances: JSON.stringify(settings.instances) }
  if (failed) Object.assign(query, failed)
  win.loadFile(startPage, { query })
}

function openInstance (url) {
  if (!settings.instances.includes(url)) settings.instances.push(url)
  settings.current = url
  saveSettings()
  setMenu()
}

function removeCurrentInstance () {
  settings.instances = settings.instances.filter((url) => url !== settings.current)
  settings.current = settings.instances[0] ?? null
  saveSettings()
  setMenu()
  if (settings.current) win.loadURL(settings.current)
  else showStartPage()
}

function setTitleBar (titleBar) {
  const remake = titleBar === 'full' || settings.titleBar === 'full'
  settings.titleBar = titleBar
  settings.bounds = win.getNormalBounds()
  saveSettings()
  setMenu()
  if (remake) {
    // A window's title bar is fixed when the window is made.
    const old = win
    createWindow()
    old.destroy()
  } else {
    win.setWindowButtonVisibility(titleBar === 'buttons')
  }
}

function zoom (step) {
  win.webContents.setZoomLevel(win.webContents.getZoomLevel() + step)
}

function setMenu () {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    mac ? { label: app.name, submenu: [{ role: 'quit' }] } : { label: 'File', submenu: [{ role: 'quit' }] },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Reload', click: () => win.webContents.reload() },
        { label: 'Zoom In', click: () => zoom(0.5) },
        { label: 'Zoom Out', click: () => zoom(-0.5) },
        // Elsewhere a window with no title bar has no menu bar either, so nothing could bring the title bar back.
        ...(mac
          ? [{ type: 'separator' }, {
              label: 'Title Bar',
              submenu: [['hidden', 'Hidden'], ['buttons', 'Window Buttons Only'], ['full', 'Full']].map(([titleBar, label]) => ({
                label,
                type: 'radio',
                checked: settings.titleBar === titleBar,
                click: () => setTitleBar(titleBar)
              }))
            }]
          : [])
      ]
    },
    {
      label: 'Instances',
      submenu: [
        ...settings.instances.map((url) => ({
          label: url,
          type: 'checkbox',
          checked: url === settings.current,
          click: () => {
            openInstance(url)
            win.loadURL(url)
          }
        })),
        ...(settings.instances.length ? [{ type: 'separator' }] : []),
        { label: 'Add Instance…', click: () => showStartPage() },
        { label: 'Remove Current Instance', enabled: settings.current !== null, click: removeCurrentInstance }
      ]
    }
  ]))
}

function createWindow () {
  const hidden = mac && settings.titleBar !== 'full'
  win = new BrowserWindow({
    ...settings.bounds,
    icon: path.join(__dirname, 'icons', 'Tuna.png'),
    ...(hidden ? { titleBarStyle: 'hidden', titleBarOverlay: true } : {})
  })
  if (hidden) win.setWindowButtonVisibility(settings.titleBar === 'buttons')

  const page = win.webContents
  const window = win

  page.setWindowOpenHandler(({ url }) => {
    if (isWeb(url) || url.startsWith('mailto:')) shell.openExternal(url)
    return { action: 'deny' }
  })

  page.on('will-navigate', (event) => {
    if (!event.isMainFrame || !page.getURL().startsWith(startURL)) return
    if (isWeb(event.url)) openInstance(event.url)
    else event.preventDefault()
  })

  page.on('did-fail-load', (event, code, description, url, isMainFrame) => {
    // -3 is a load given up for another, as when a page redirects.
    if (isMainFrame && code !== -3 && !url.startsWith(startURL)) showStartPage({ failed: url, error: description })
  })

  window.on('close', () => {
    settings.bounds = window.getNormalBounds()
    saveSettings()
  })

  if (settings.current) win.loadURL(settings.current)
  else showStartPage()
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  app.on('window-all-closed', () => app.quit())

  app.whenReady().then(() => {
    loadSettings()

    // Electron grants every permission a page asks for unless told otherwise.
    const granted = ['clipboard-read', 'clipboard-sanitized-write']
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
      const audio = permission === 'media' && details.mediaTypes.every((type) => type === 'audio')
      callback(isInstance(details.requestingUrl) && (audio || granted.includes(permission)))
    })
    session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) => {
      const audio = permission === 'media' && details.mediaType === 'audio'
      return isInstance(origin) && (audio || granted.includes(permission))
    })

    setMenu()
    createWindow()
  })
}
