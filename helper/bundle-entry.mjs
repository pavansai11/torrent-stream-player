// Entry for the single-file helper build: embeds the player page so the helper
// can serve it on its own (for example to a phone with --lan). The build fills in the values.
// Quiet the expected notice that uTP is missing; TCP covers the same peers.
const warn = console.warn
console.warn = (...a) => { if (!String(a[0]).includes('uTP not supported')) warn(...a) }
// Android (Termux) refuses to list network interfaces; treat that as none instead of crashing.
import os from 'node:os'
import { syncBuiltinESMExports } from 'node:module'
const listIfaces = os.networkInterfaces
os.networkInterfaces = (...a) => { try { return listIfaces(...a) } catch { return {} } }
syncBuiltinESMExports()
globalThis.__TSP_ASSETS = { 'index.html': __TSP_INDEX__, 'webtorrent.min.js': __TSP_WT__, 'sw.min.js': __TSP_SW__ }
await import('./server.mjs')
