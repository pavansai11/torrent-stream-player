#!/usr/bin/env node
// Torrent stream helper: a small local server that joins torrents like a desktop
// client (TCP, uTP, DHT, UDP/HTTP trackers) and streams the chosen file to the
// web player over HTTP with seeking. Run it, keep the window open, use the player.

import http from 'node:http'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import WebTorrent from 'webtorrent'

const VERSION = '1.0.0'
const args = process.argv.slice(2)
const flag = name => args.includes('--' + name)
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : def }

if (flag('help') || flag('h')) {
  console.log(`Torrent stream helper ${VERSION}

Usage: node helper.mjs [--lan] [--port 8888] [--dir <folder>] [--keep]

  --lan     Also listen on your Wi-Fi network, so a phone or TV on the same
            network can open the player from this computer.
  --port    Port to listen on (default 8888).
  --dir     Folder for downloaded data (default: a temp folder).
  --keep    Keep downloaded data when a torrent is closed or the helper stops.
  --allow-origin <url>  Let another web page (for example your own copy of the player) use the helper.`)
  process.exit(0)
}

const PORT = Number(opt('port', 8888))
const LAN = flag('lan')
const KEEP = flag('keep')
const DIR = path.resolve(opt('dir', path.join(os.tmpdir(), 'torrent-stream-helper')))
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Web pages allowed to control the helper. Pages served by the helper itself are always allowed.
const ALLOWED_ORIGINS = new Set(['https://pavansai11.github.io', ...(opt('allow-origin', '') ? [opt('allow-origin', '')] : [])])

const PLAYABLE = /\.(mp4|m4v|webm|mkv|mov|avi|ogv|ogg|mp3|m4a|wav|flac|aac|opus|ts|m2ts)$/i
const VIDEO = /\.(mp4|m4v|webm|mkv|mov|avi|ogv|ts|m2ts)$/i
const MIME = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime', '.avi': 'video/x-msvideo', '.ogv': 'video/ogg', '.ogg': 'audio/ogg',
  '.ts': 'video/mp2t', '.m2ts': 'video/mp2t', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
  '.wav': 'audio/wav', '.flac': 'audio/flac', '.aac': 'audio/aac', '.opus': 'audio/ogg',
  '.mka': 'audio/x-matroska', '.ac3': 'audio/ac3', '.eac3': 'audio/eac3',
  '.srt': 'text/plain; charset=utf-8', '.vtt': 'text/vtt; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8'
}

fs.mkdirSync(DIR, { recursive: true })
const client = new WebTorrent({ maxConns: 80 })
client.on('error', e => console.error('Error:', e.message || e))

const find = hash => client.torrents.find(t => t.infoHash === hash)

function info (t) {
  return {
    infoHash: t.infoHash,
    ready: t.ready,
    name: t.name || null,
    progress: t.progress || 0,
    downloadSpeed: t.downloadSpeed,
    uploadSpeed: t.uploadSpeed,
    numPeers: t.numPeers,
    downloaded: t.downloaded,
    timeRemaining: t.timeRemaining,
    done: t.done,
    magnetURI: t.magnetURI,
    files: t.ready
      ? t.files.map((f, i) => ({ i, name: f.name, path: f.path, length: f.length, progress: f.progress, playable: PLAYABLE.test(f.name), video: VIDEO.test(f.name) }))
      : []
  }
}

function addTorrent (id) {
  return new Promise((resolve, reject) => {
    let t
    const onErr = e => reject(e)
    try {
      t = client.add(id, { path: DIR, deselect: true }, () => {})
    } catch (e) { return reject(e) }
    // A duplicate add resolves to the existing torrent.
    t.once('error', onErr)
    const done = () => { t.removeListener('error', onErr); resolve(t) }
    if (t.infoHash) done()
    else t.once('infoHash', done)
    t.on('warning', w => process.env.DEBUG && console.warn('warning:', w.message || w))
    t.once('ready', () => console.log(`Ready: ${t.name} (${t.files.length} file${t.files.length === 1 ? '' : 's'})`))
  })
}

function selectOnly (t, i) {
  t.files.forEach((f, j) => { if (j !== i) f.deselect() })
  t.files[i].select()
}

function removeTorrent (t) {
  return new Promise(resolve => t.destroy({ destroyStore: !KEEP }, () => resolve()))
}

// ---- HTTP ----

function cors (req, res) {
  const origin = req.headers.origin
  if (!origin) return true
  const self = `http://${req.headers.host}`
  if (origin === self || ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range')
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges')
    res.setHeader('Access-Control-Allow-Private-Network', 'true')
    return true
  }
  return false
}

const json = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(obj))
}

async function readBody (req, limit = 20 * 1024 * 1024) {
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > limit) throw new Error('Body too large')
    chunks.push(c)
  }
  return Buffer.concat(chunks)
}

async function streamFile (req, res, file) {
  const total = file.length
  const type = MIME[path.extname(file.name).toLowerCase()] || 'application/octet-stream'
  let start = 0, end = total - 1, code = 200
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
  if (m) {
    if (m[1] === '') { start = Math.max(0, total - Number(m[2])) } else { start = Number(m[1]); if (m[2] !== '') end = Math.min(Number(m[2]), total - 1) }
    if (start > end || start >= total) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` })
      return res.end()
    }
    code = 206
  }
  const headers = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Content-Length': end - start + 1,
    'Cache-Control': 'no-store',
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`
  }
  if (code === 206) headers['Content-Range'] = `bytes ${start}-${end}/${total}`
  res.writeHead(code, headers)
  if (req.method === 'HEAD') return res.end()

  // createReadStream fetches the needed pieces first, so playback starts and seeks fast.
  const stream = file.createReadStream({ start, end })
  let closed = false
  res.on('close', () => { closed = true; stream.destroy() })
  try {
    for await (const chunk of stream) {
      if (closed) break
      if (!res.write(chunk)) await once(res, 'drain')
    }
    res.end()
  } catch (e) {
    if (!closed) res.destroy()
  }
}

function serveStatic (res, name) {
  const allowed = { '/': 'index.html', '/index.html': 'index.html', '/webtorrent.min.js': 'webtorrent.min.js', '/sw.min.js': 'sw.min.js' }
  const file = allowed[name]
  if (!file) return false
  const type = MIME[path.extname(file)] || 'application/octet-stream'
  const embedded = globalThis.__TSP_ASSETS && globalThis.__TSP_ASSETS[file]
  if (embedded) {
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' })
    res.end(embedded)
    return true
  }
  const p = path.join(ROOT, file)
  if (!fs.existsSync(p)) return false
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' })
  fs.createReadStream(p).pipe(res)
  return true
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const p = url.pathname
  const okOrigin = cors(req, res)
  if (req.method === 'OPTIONS') { res.writeHead(okOrigin ? 204 : 403); return res.end() }

  try {
    // Streams are read by <video> and players like VLC; they carry no origin.
    let m = /^\/stream\/([a-f0-9]{40})\/(\d+)(?:\/.*)?$/.exec(p)
    if (m && (req.method === 'GET' || req.method === 'HEAD')) {
      const t = find(m[1])
      if (!t || !t.ready) return json(res, 404, { error: 'Torrent not loaded' })
      const f = t.files[Number(m[2])]
      if (!f) return json(res, 404, { error: 'No such file' })
      return await streamFile(req, res, f)
    }

    if (p === '/api/ping') return json(res, 200, { ok: true, app: 'torrent-stream-helper', version: VERSION, lan: LAN })

    if (p.startsWith('/api/')) {
      if (!okOrigin) return json(res, 403, { error: 'This page is not allowed to use the helper' })

      if (p === '/api/add' && req.method === 'POST') {
        const body = await readBody(req)
        const text = body.toString('utf8').trim()
        let id
        if (/^magnet:\?/i.test(text) || /^[a-f0-9]{40}$/i.test(text) || /^https?:\/\//i.test(text)) id = text
        else if (body.length && body[0] === 0x64) id = body // bencoded .torrent ("d...")
        else return json(res, 400, { error: 'Send a magnet link, info hash, torrent URL or .torrent file' })
        // Only one torrent at a time keeps all bandwidth on what is being watched.
        for (const old of [...client.torrents]) if (!(typeof id === 'string' && id.toLowerCase().includes(old.infoHash))) await removeTorrent(old)
        let t
        try { t = await addTorrent(id) } catch (e) {
          // Same torrent again (for example after a page reload): reuse it.
          const d = /duplicate torrent ([a-f0-9]{40})/i.exec(e.message || '')
          if (!d || !(t = find(d[1]))) throw e
        }
        return json(res, 200, info(t))
      }

      m = /^\/api\/t\/([a-f0-9]{40})(?:\/(select)\/(\d+))?$/.exec(p)
      if (m) {
        const t = find(m[1])
        if (!t) return json(res, 404, { error: 'Torrent not loaded' })
        if (req.method === 'GET' && !m[2]) return json(res, 200, info(t))
        if (req.method === 'POST' && m[2] === 'select') {
          if (!t.ready || !t.files[Number(m[3])]) return json(res, 409, { error: 'Not ready' })
          selectOnly(t, Number(m[3]))
          return json(res, 200, info(t))
        }
        if (req.method === 'DELETE' && !m[2]) { await removeTorrent(t); return json(res, 200, { ok: true }) }
      }
      return json(res, 404, { error: 'Not found' })
    }

    if (req.method === 'GET' && serveStatic(res, p)) return
    json(res, 404, { error: 'Not found' })
  } catch (e) {
    console.error('Request failed:', e.message || e)
    if (!res.headersSent) json(res, 500, { error: String(e.message || e) })
    else res.destroy()
  }
})

function lanAddresses () {
  const out = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address)
  }
  return out
}

server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is already in use. Is the helper already running? Or start with --port 8899.`)
  else console.error(e)
  process.exit(1)
})

server.listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`\nTorrent stream helper ${VERSION} is running.`)
  console.log(`  Player on this computer: http://localhost:${PORT}`)
  if (PORT === 8888) console.log('  Or open https://pavansai11.github.io/torrent-stream-player/ and it will use this helper.')
  if (LAN) {
    const ips = lanAddresses()
    for (const ip of ips) console.log(`  On your phone or TV (same Wi-Fi): http://${ip}:${PORT}`)
    if (!ips.length) console.log(`  On your phone or TV (same Wi-Fi): http://<this device's IP address>:${PORT} (find the IP in its Wi-Fi settings)`)
  }
  else console.log('  To watch on a phone on the same Wi-Fi, restart with --lan')
  console.log(`  Downloads go to ${DIR}${KEEP ? '' : ' (deleted when you close a torrent or stop the helper)'}`)
  console.log('Keep this window open while you watch. Press Ctrl+C to stop.\n')
})

let stopping = false
async function shutdown () {
  if (stopping) process.exit(0)
  stopping = true
  console.log('\nStopping…')
  server.close()
  await Promise.all([...client.torrents].map(removeTorrent))
  client.destroy(() => process.exit(0))
  setTimeout(() => process.exit(0), 3000).unref()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
