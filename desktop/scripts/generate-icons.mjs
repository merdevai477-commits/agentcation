// Generates build/icon.ico (16/32/48/256), build/tray.png, and verifies the protocol scheme
// in electron-builder.yml matches PROTOCOL_SCHEME from lib/desktop-constants.ts.
// Uses pure-JS jimp + png-to-ico (no native sharp binary).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Jimp } from 'jimp'
import pngToIco from 'png-to-ico'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const out = path.join(root, 'build')
const source = path.resolve(root, '../public/icon-512.png')
const SIZES = [16, 32, 48, 256]

function fail(msg) {
  console.error(`[icons] ${msg}`)
  process.exit(1)
}

fs.mkdirSync(out, { recursive: true })
if (!fs.existsSync(source)) fail(`missing source icon: ${source}`)

const base = await Jimp.read(source)
const pngs = await Promise.all(
  SIZES.map(async (s) => {
    const img = base.clone().contain({ w: s, h: s })
    return img.getBuffer('image/png')
  }),
)
const ico = await pngToIco(pngs)
fs.writeFileSync(path.join(out, 'icon.ico'), ico)

const trayBuf = await base.clone().contain({ w: 32, h: 32 }).getBuffer('image/png')
fs.writeFileSync(path.join(out, 'tray.png'), trayBuf)

// Verify ICO directory: reserved=0, type=1, count, then 16-byte entries (width/height 0 == 256).
const buf = fs.readFileSync(path.join(out, 'icon.ico'))
if (buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) fail('icon.ico has an invalid header')
const count = buf.readUInt16LE(4)
const found = new Set()
for (let i = 0; i < count; i++) {
  const w = buf[6 + i * 16]
  found.add(w === 0 ? 256 : w)
}
for (const s of SIZES) if (!found.has(s)) fail(`icon.ico is missing the ${s}px size (has: ${[...found]})`)
console.log(`[icons] icon.ico OK — sizes: ${[...found].sort((a, b) => a - b).join(', ')}`)

// Verify protocol scheme single source of truth.
const consts = fs.readFileSync(path.resolve(root, '../lib/desktop-constants.ts'), 'utf8')
const scheme = /PROTOCOL_SCHEME\s*=\s*'([^']+)'/.exec(consts)?.[1]
if (!scheme) fail('PROTOCOL_SCHEME not found in lib/desktop-constants.ts')
const yml = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8')
const m = /schemes:\s*\n((?:\s+-\s*\S+\s*\n?)+)/.exec(yml)
const schemes = m ? [...m[1].matchAll(/-\s*(\S+)/g)].map((x) => x[1]) : []
if (schemes.length !== 1 || schemes[0] !== scheme) {
  fail(`electron-builder.yml schemes ${JSON.stringify(schemes)} != PROTOCOL_SCHEME '${scheme}'`)
}
console.log(`[icons] protocol scheme OK — ${scheme}://`)
