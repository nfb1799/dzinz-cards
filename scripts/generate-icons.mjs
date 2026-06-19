// Generates the PWA PNG icons with no external image deps — a tiny hand-rolled
// PNG encoder (Node's zlib does the heavy lifting). Draws the DZINZ CARDS mark:
// a gold card silhouette on the brand-dark background, with a "D" cut into it.
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PUBLIC = join(__dirname, '..', 'public')
mkdirSync(PUBLIC, { recursive: true })

const BG = [0x0f, 0x0f, 0x0f]
const GOLD = [0xc9, 0xa8, 0x4c]

// CRC32 table for PNG chunk checksums.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}
function encodePNG(size, pixels) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type: truecolor RGB
  // raw scanlines, each prefixed with filter byte 0
  const raw = Buffer.alloc(size * (size * 3 + 1))
  let p = 0
  for (let y = 0; y < size; y++) {
    raw[p++] = 0
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixels(x, y, size)
      raw[p++] = r
      raw[p++] = g
      raw[p++] = b
    }
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Rounded-rectangle hit test.
function inRoundedRect(x, y, left, top, right, bottom, radius) {
  if (x < left || x > right || y < top || y > bottom) return false
  const corners = [
    [left + radius, top + radius],
    [right - radius, top + radius],
    [left + radius, bottom - radius],
    [right - radius, bottom - radius],
  ]
  const nearLeft = x < left + radius
  const nearRight = x > right - radius
  const nearTop = y < top + radius
  const nearBottom = y > bottom - radius
  if ((nearLeft || nearRight) && (nearTop || nearBottom)) {
    const cx = nearLeft ? corners[0][0] : corners[1][0]
    const cy = nearTop ? corners[0][1] : corners[2][1]
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius
  }
  return true
}

// Map a pixel into a letter's normalized [0,1] box; null if outside.
function letterUV(x, y, s, bx, by, bw, bh) {
  const u = (x - bx * s) / (bw * s)
  const v = (y - by * s) / (bh * s)
  if (u < 0 || u > 1 || v < 0 || v > 1) return null
  return [u, v]
}

// "D" in normalized space: vertical stem + a right-side bowl (annular sector).
function isD(uv) {
  if (!uv) return false
  const [u, v] = uv
  if (u <= 0.26) return true // stem
  const cx = 0.26
  const cy = 0.5
  const outer = ((u - cx) / 0.74) ** 2 + ((v - cy) / 0.5) ** 2 <= 1
  const inner = ((u - cx) / 0.46) ** 2 + ((v - cy) / 0.32) ** 2 <= 1
  return outer && !inner
}

// "Z": top bar + bottom bar + corner-to-corner diagonal.
function isZ(uv) {
  if (!uv) return false
  const [u, v] = uv
  const bar = 0.2
  if (v <= bar || v >= 1 - bar) return true
  return Math.abs(u + v - 1) <= bar * 0.95 // diagonal band
}

// The "DZ" monogram, cut out of the gold card.
function inMonogram(x, y, s) {
  return (
    isD(letterUV(x, y, s, 0.27, 0.35, 0.2, 0.3)) ||
    isZ(letterUV(x, y, s, 0.53, 0.35, 0.2, 0.3))
  )
}

function makeIcon(size, maskable) {
  // Maskable icons need their content inside the safe zone (~80%), so the card
  // is drawn a touch smaller with more padding.
  const pad = maskable ? size * 0.2 : size * 0.16
  const radius = size * 0.1
  return encodePNG(size, (x, y, s) => {
    const onCard = inRoundedRect(x, y, pad, pad, s - pad, s - pad, radius)
    if (!onCard) return BG
    // The "DZ" monogram is cut out of the gold card (shows brand-dark through).
    if (inMonogram(x, y, s)) return BG
    return GOLD
  })
}

writeFileSync(join(PUBLIC, 'pwa-192x192.png'), makeIcon(192, false))
writeFileSync(join(PUBLIC, 'pwa-512x512.png'), makeIcon(512, false))
writeFileSync(join(PUBLIC, 'pwa-maskable-512x512.png'), makeIcon(512, true))
writeFileSync(join(PUBLIC, 'apple-touch-icon.png'), makeIcon(180, false))
console.log('Generated PWA icons in public/')
