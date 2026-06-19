import { useEffect, useRef, useState } from 'react'
import { recognize, parseCardText } from '../lib/ocr.js'
import { searchCards } from '../lib/tcgApi.js'
import { money } from '../lib/format.js'
import { Modal } from './ui.jsx'

// Card aspect ratio (2.5" x 3.5") for the framing guide / crop.
const CARD_RATIO = 2.5 / 3.5

export default function CardScanner({ onPick, onClose }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const [phase, setPhase] = useState('camera') // camera | processing | review
  const [error, setError] = useState('')
  const [captured, setCaptured] = useState('')
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  const [results, setResults] = useState(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')

  // Start / stop the camera.
  useEffect(() => {
    let cancelled = false
    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => {})
        }
      } catch {
        setError('Camera unavailable. Grant camera access, or close this and search manually.')
      }
    }
    if (phase === 'camera') start()
    return () => {
      cancelled = true
    }
  }, [phase])

  // Stop the camera whenever we leave the scanner entirely.
  useEffect(() => {
    return () => streamRef.current?.getTracks().forEach((t) => t.stop())
  }, [])

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }

  const capture = async () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return

    // Crop the centered, card-shaped region to cut background noise.
    const vw = video.videoWidth
    const vh = video.videoHeight
    let cw = vw * 0.92
    let ch = cw / CARD_RATIO
    if (ch > vh * 0.92) {
      ch = vh * 0.92
      cw = ch * CARD_RATIO
    }
    const sx = (vw - cw) / 2
    const sy = (vh - ch) / 2

    // Upscale a bit for sharper OCR, capped for speed.
    const scale = Math.min(2, 1100 / cw)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(cw * scale)
    canvas.height = Math.round(ch * scale)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height)

    setCaptured(canvas.toDataURL('image/jpeg', 0.85))
    stopCamera()
    setPhase('processing')
    setError('')

    try {
      const text = await recognize(canvas)
      const parsed = parseCardText(text)
      setName(parsed.name)
      setNumber(parsed.number || '')
      setPhase('review')
      // Auto-search if we got a usable name.
      if (parsed.name) runSearch(parsed.name, parsed.number)
    } catch {
      setError('Could not read the card. Retake the photo or type the name below.')
      setPhase('review')
    }
  }

  const runSearch = async (n = name, num = number) => {
    const term = [n, num].filter(Boolean).join(' ').trim()
    if (!term) return
    setSearching(true)
    setSearchError('')
    setResults(null)
    try {
      const cards = await searchCards(term)
      setResults(cards)
    } catch {
      setSearchError(navigator.onLine ? 'Lookup failed. Try again.' : 'Offline — connect to look up the match.')
    } finally {
      setSearching(false)
    }
  }

  const retake = () => {
    setCaptured('')
    setResults(null)
    setName('')
    setNumber('')
    setError('')
    setPhase('camera')
  }

  return (
    <Modal title="Scan a card" onClose={onClose}>
      {phase === 'camera' && (
        <div className="scanner">
          {error ? (
            <div className="lookup-msg error">{error}</div>
          ) : (
            <div className="scan-stage">
              <video ref={videoRef} playsInline muted className="scan-video" />
              <div className="scan-guide" />
              <div className="scan-hint">Fit the whole card inside the frame</div>
            </div>
          )}
          <button className="btn btn-gold btn-block" onClick={capture} disabled={!!error}>
            📷 Capture
          </button>
        </div>
      )}

      {phase === 'processing' && (
        <div className="scanner">
          {captured && <img src={captured} alt="" className="scan-shot" />}
          <div className="lookup-msg" style={{ textAlign: 'center' }}>
            Reading card…
          </div>
        </div>
      )}

      {phase === 'review' && (
        <div className="scanner">
          {captured && <img src={captured} alt="" className="scan-shot" />}
          {error && <div className="lookup-msg error">{error}</div>}

          <div className="row-2">
            <div className="field" style={{ marginBottom: 8 }}>
              <label>Detected name</label>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Card name"
                onKeyDown={(e) => e.key === 'Enter' && runSearch()}
              />
            </div>
            <div className="field" style={{ marginBottom: 8 }}>
              <label>Number</label>
              <input
                className="input"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder="125"
                onKeyDown={(e) => e.key === 'Enter' && runSearch()}
              />
            </div>
          </div>

          <div className="modal-actions" style={{ marginBottom: 4 }}>
            <button className="btn btn-ghost" onClick={retake}>
              ↻ Retake
            </button>
            <button className="btn btn-gold" onClick={() => runSearch()} disabled={!name.trim() || searching}>
              {searching ? 'Searching…' : 'Search'}
            </button>
          </div>

          {searchError && <div className="lookup-msg error">{searchError}</div>}
          {results && results.length === 0 && (
            <div className="lookup-msg">No matches — adjust the name/number and search again.</div>
          )}
          {results && results.length > 0 && (
            <div className="lookup-results">
              {results.map((r) => (
                <button type="button" key={r.id} className="lookup-row" onClick={() => onPick(r)}>
                  {r.image ? (
                    <img className="lookup-thumb" src={r.image} alt="" loading="lazy" />
                  ) : (
                    <div className="lookup-thumb placeholder" />
                  )}
                  <div className="lookup-info">
                    <div className="lookup-name">{r.name}</div>
                    <div className="lookup-sub">
                      {r.set}
                      {r.number ? ` · #${r.number}` : ''}
                    </div>
                  </div>
                  {r.price != null && <div className="lookup-price">{money(r.price)}</div>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
