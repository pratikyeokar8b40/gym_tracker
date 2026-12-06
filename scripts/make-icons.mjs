/**
 * Draws the IRONHOUSE app icons (black field, lime barbell) as PNGs so the
 * manifest needs no binary asset from outside the repo.
 *
 * Run: bun scripts/make-icons.mjs
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BACKGROUND = [10, 10, 10]
const LIME = [158, 255, 0]

const table = new Uint32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  table[n] = c >>> 0
}

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = table[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  const put = (x, y, [r, g, b], alpha = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    const at = y * (size * 4 + 1) + 1 + x * 4
    raw[at] = r
    raw[at + 1] = g
    raw[at + 2] = b
    raw[at + 3] = alpha
  }
  const rect = (x0, y0, x1, y1, color) => {
    for (let y = Math.round(y0 * size); y < Math.round(y1 * size); y += 1)
      for (let x = Math.round(x0 * size); x < Math.round(x1 * size); x += 1)
        put(x, y, color)
  }

  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) put(x, y, BACKGROUND)

  // Bar, then a plate on each side.
  rect(0.2, 0.455, 0.8, 0.545, LIME)
  rect(0.13, 0.32, 0.26, 0.68, LIME)
  rect(0.74, 0.32, 0.87, 0.68, LIME)
  rect(0.09, 0.395, 0.14, 0.605, LIME)
  rect(0.86, 0.395, 0.91, 0.605, LIME)

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk(
      'IHDR',
      (() => {
        const head = Buffer.alloc(13)
        head.writeUInt32BE(size, 0)
        head.writeUInt32BE(size, 4)
        head[8] = 8
        head[9] = 6
        return head
      })(),
    ),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(root, 'public/icons')
mkdirSync(out, { recursive: true })

for (const size of [180, 192, 512]) {
  const file = size === 180 ? 'apple-touch-icon.png' : `icon-${size}.png`
  writeFileSync(resolve(out, file), png(size))
  console.log(`wrote public/icons/${file}`)
}
