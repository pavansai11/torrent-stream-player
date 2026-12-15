// Builds helper.mjs: the whole helper in one file that runs with plain `node helper.mjs`.
import { build } from 'esbuild'
import fs from 'node:fs'
const txt = f => JSON.stringify(fs.readFileSync(f, 'utf8'))
await build({
  entryPoints: ['helper/bundle-entry.mjs'],
  outfile: 'helper.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  minify: true,
  legalComments: 'none',
  define: { __TSP_INDEX__: txt('index.html'), __TSP_WT__: txt('webtorrent.min.js'), __TSP_SW__: txt('sw.min.js') },
  alias: { 'webrtc-polyfill': './helper/webrtc-stub.mjs' },
  external: ['utp-native', 'bufferutil', 'utf-8-validate', 'node-datachannel', 'node-datachannel/*'],
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" }
})
console.log('Built helper.mjs')
