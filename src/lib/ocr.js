// On-device OCR via Tesseract.js, used only when adding a card: read the card's
// printed name + collector number off a camera frame, then feed that into the
// normal TCG lookup. All assets are self-hosted under /tesseract so it works
// offline once they've been fetched (the service worker caches them).
import { createWorker } from 'tesseract.js'

const BASE = import.meta.env.BASE_URL // './' — resolves under any deploy path
const ASSETS = BASE + 'tesseract'

let workerPromise = null

// Lazily create a single reusable worker (init is the slow part — keep it warm).
function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker('eng', 1 /* OEM: LSTM_ONLY */, {
      workerPath: `${ASSETS}/worker.min.js`,
      corePath: ASSETS,
      langPath: ASSETS,
      gzip: false, // we ship the uncompressed fast traineddata
    }).catch((err) => {
      workerPromise = null // allow a later retry
      throw err
    })
  }
  return workerPromise
}

// Run OCR on a canvas/blob/image. onProgress receives 0..1.
export async function recognize(image, onProgress) {
  const worker = await getWorker()
  if (onProgress) {
    // The logger is set at create time in v7, so poll-free progress isn't
    // available per-call; we just report start/end around recognize.
    onProgress(0.1)
  }
  const { data } = await worker.recognize(image)
  if (onProgress) onProgress(1)
  return data.text || ''
}

// Best-effort parse of OCR text into a card name and collector number.
export function parseCardText(text) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

  // Collector number: prefer the "125/197" form, else alphanumeric like
  // "TG12", "SV107", "SWSH284".
  let number = null
  const slash = text.match(/\b(\d{1,3})\s*\/\s*\d{1,3}\b/)
  if (slash) {
    number = slash[1]
  } else {
    const alnum = text.match(/\b([A-Z]{1,4}\d{1,3}[A-Za-z]?)\b/)
    if (alnum) number = alnum[1]
  }

  // Name: the line that looks most like a card name — mostly letters, not too
  // long, earliest wins on ties. The big name banner is usually near the top.
  let name = ''
  let bestScore = 0
  lines.slice(0, 8).forEach((line, i) => {
    const letters = (line.match(/[A-Za-z]/g) || []).length
    if (letters < 3 || line.length > 30) return
    const ratio = letters / line.length
    if (ratio < 0.55) return
    // Reward letter count and earlier position.
    const score = letters + (8 - i) * 0.5
    if (score > bestScore) {
      bestScore = score
      name = line.replace(/[^A-Za-z0-9 '.\-:]/g, '').trim()
    }
  })

  return { name, number }
}
