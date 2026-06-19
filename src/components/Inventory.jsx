import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store.jsx'
import { CONDITIONS, money } from '../lib/format.js'
import { searchCards } from '../lib/tcgApi.js'
import { Modal, ConditionPill, SearchIcon, useToast } from './ui.jsx'
import CardScanner from './CardScanner.jsx'

const BLANK = { name: '', set: '', number: '', image: '', condition: 'NM', quantity: '1', cost: '', price: '' }

export default function Inventory() {
  const { inventory, addCard, updateCard, deleteCard, recordSale } = useStore()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null) // card object | 'new' | null
  const [toast, showToast] = useToast()

  // Current multi-card sale: { [cardId]: { qty, price } }
  const [sale, setSale] = useState({})
  const [payment, setPayment] = useState('Cash')
  const [trayOpen, setTrayOpen] = useState(true)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return inventory
    return inventory.filter(
      (c) => c.name.toLowerCase().includes(q) || c.set.toLowerCase().includes(q),
    )
  }, [inventory, query])

  const saleLines = useMemo(
    () =>
      Object.entries(sale)
        .map(([cardId, line]) => {
          const card = inventory.find((c) => c.id === cardId)
          return card ? { card, ...line } : null
        })
        .filter(Boolean),
    [sale, inventory],
  )
  const saleCount = saleLines.reduce((n, l) => n + l.qty, 0)

  const addToSale = (card) => {
    setSale((prev) => {
      const existing = prev[card.id]
      const nextQty = Math.min((existing?.qty || 0) + 1, card.quantity)
      return { ...prev, [card.id]: { qty: nextQty, price: existing?.price ?? String(card.price) } }
    })
    setTrayOpen(true)
  }
  const setSaleQty = (cardId, qty) => {
    const card = inventory.find((c) => c.id === cardId)
    const capped = Math.max(0, Math.min(qty, card ? card.quantity : qty))
    setSale((prev) => {
      if (capped <= 0) {
        const next = { ...prev }
        delete next[cardId]
        return next
      }
      return { ...prev, [cardId]: { ...prev[cardId], qty: capped } }
    })
  }
  const setSalePrice = (cardId, price) =>
    setSale((prev) => ({ ...prev, [cardId]: { ...prev[cardId], price } }))
  const removeFromSale = (cardId) =>
    setSale((prev) => {
      const next = { ...prev }
      delete next[cardId]
      return next
    })
  const confirmSale = () => {
    const lines = saleLines.map((l) => ({
      cardId: l.card.id,
      qty: l.qty,
      price: Number(l.price) || 0,
    }))
    const tx = recordSale(lines, payment)
    if (tx) {
      setSale({})
      showToast(`Sold ${tx.items.length} item${tx.items.length === 1 ? '' : 's'} — ${money(tx.total)}`)
    }
  }

  return (
    <div style={{ paddingBottom: saleCount ? 140 : 0 }}>
      <div className="section-head">
        <h2>Inventory</h2>
        <button className="btn btn-gold btn-sm" onClick={() => setEditing('new')}>
          + Add card
        </button>
      </div>

      <div className="searchbar">
        <SearchIcon />
        <input
          className="input"
          placeholder="Search by name or set"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="empty">
          {inventory.length === 0
            ? 'No cards yet.\nTap “Add card” to build your inventory.'
            : 'No cards match your search.'}
        </div>
      ) : (
        filtered.map((card) => (
          <CardRow
            key={card.id}
            card={card}
            inSale={sale[card.id]?.qty || 0}
            onSell={() => addToSale(card)}
            onEdit={() => setEditing(card)}
            onDelete={() => {
              if (confirm(`Delete “${card.name}” from inventory?`)) {
                deleteCard(card.id)
                removeFromSale(card.id)
                showToast('Card deleted')
              }
            }}
          />
        ))
      )}

      {editing && (
        <CardForm
          card={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaveNew={(data, bulk) => {
            addCard(data)
            showToast('Card added')
            return bulk
          }}
          onSaveEdit={(id, data) => {
            updateCard(id, data)
            showToast('Saved')
          }}
        />
      )}

      {saleCount > 0 && (
        <SaleTray
          lines={saleLines}
          count={saleCount}
          open={trayOpen}
          payment={payment}
          onToggle={() => setTrayOpen((o) => !o)}
          onQty={setSaleQty}
          onPrice={setSalePrice}
          onRemove={removeFromSale}
          onPayment={setPayment}
          onClear={() => setSale({})}
          onConfirm={confirmSale}
        />
      )}
      {toast}
    </div>
  )
}

function CardRow({ card, inSale, onSell, onEdit, onDelete }) {
  const soldOut = card.quantity <= 0
  const maxed = inSale >= card.quantity
  return (
    <div className={'card-item' + (soldOut ? ' sold-out' : '')}>
      <div className="card-top">
        <div className="card-id">
          {card.image && <img className="card-thumb" src={card.image} alt="" loading="lazy" />}
          <div style={{ minWidth: 0 }}>
            <div className="card-name">{card.name}</div>
            <div className="card-set">
              {[card.set || '—', card.number && `#${card.number}`].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
          {soldOut && <span className="soldout-tag">SOLD OUT</span>}
          <ConditionPill value={card.condition} />
        </div>
      </div>
      <div className="card-meta">
        <span>
          Qty <b>{card.quantity}</b>
        </span>
        <span>
          Cost <b>{money(card.cost)}</b>
        </span>
        <span>
          Asking <b>{money(card.price)}</b>
        </span>
      </div>
      <div className="card-actions">
        <button className="btn btn-gold btn-sm" onClick={onSell} disabled={soldOut || maxed}>
          {inSale ? `In sale · ${inSale}` : 'Sell'}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onEdit}>
          Edit
        </button>
        <button className="btn btn-danger btn-sm" onClick={onDelete}>
          Delete
        </button>
      </div>
    </div>
  )
}

// --- Multi-card sale tray ---------------------------------------------------
function SaleTray({ lines, count, open, payment, onToggle, onQty, onPrice, onRemove, onPayment, onClear, onConfirm }) {
  const total = lines.reduce((n, l) => n + l.qty * (Number(l.price) || 0), 0)
  return (
    <div className="sale-tray">
      <button className="sale-handle" onClick={onToggle}>
        <span className="label">
          Sale
          <span className="count">{count}</span>
        </span>
        <span className="sale-total">{money(total)}</span>
      </button>

      {open && (
        <div className="sale-body">
          {lines.map((l) => (
            <div key={l.card.id} className="sale-line">
              <div className="sale-line-info">
                <div className="sale-line-name">{l.card.name}</div>
                <div className="sale-line-sub">
                  {l.card.condition} · {l.card.quantity} in stock
                </div>
              </div>
              <div className="qty-stepper">
                <button onClick={() => onQty(l.card.id, l.qty - 1)} aria-label="Decrease">
                  −
                </button>
                <span className="qty-val">{l.qty}</span>
                <button
                  onClick={() => onQty(l.card.id, l.qty + 1)}
                  disabled={l.qty >= l.card.quantity}
                  aria-label="Increase"
                >
                  +
                </button>
              </div>
              <input
                className="price-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={l.price}
                onChange={(e) => onPrice(l.card.id, e.target.value)}
                onFocus={(e) => e.target.select()}
                aria-label="Final price each"
              />
              <button
                className="sale-remove"
                onClick={() => onRemove(l.card.id)}
                aria-label="Remove"
              >
                ×
              </button>
            </div>
          ))}

          <div className="sale-tray-foot">
            <button className="btn btn-ghost btn-sm" onClick={onClear}>
              Clear sale
            </button>
          </div>

          <div className="pay-toggle">
            <button
              className={'pay-opt' + (payment === 'Cash' ? ' active-cash' : '')}
              onClick={() => onPayment('Cash')}
            >
              💵 Cash
            </button>
            <button
              className={'pay-opt' + (payment === 'Venmo' ? ' active-venmo' : '')}
              onClick={() => onPayment('Venmo')}
            >
              📱 Venmo
            </button>
          </div>

          <button className="btn btn-gold btn-block" onClick={onConfirm}>
            Confirm sale · {money(total)}
          </button>
        </div>
      )}
    </div>
  )
}

// --- Add / edit form (with online card lookup) ------------------------------
function CardForm({ card, onClose, onSaveNew, onSaveEdit }) {
  const isNew = !card
  const [form, setForm] = useState(
    card
      ? { ...card, quantity: String(card.quantity), cost: String(card.cost), price: String(card.price) }
      : BLANK,
  )
  const [bulk, setBulk] = useState(false)
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const valid = form.name.trim().length > 0

  const submit = (e) => {
    e.preventDefault()
    if (!valid) return
    if (isNew) {
      const keepOpen = onSaveNew(form, bulk)
      if (keepOpen) {
        setForm({ ...BLANK, set: form.set, condition: form.condition })
      } else {
        onClose()
      }
    } else {
      onSaveEdit(card.id, form)
      onClose()
    }
  }

  // Autofill from a looked-up card: name, set, number, image, suggested ask.
  const applyLookup = (result) => {
    setForm((f) => ({
      ...f,
      name: result.name,
      set: result.set,
      number: result.number || '',
      image: result.image || '',
      price: result.price != null ? result.price.toFixed(2) : f.price,
    }))
  }

  return (
    <Modal title={isNew ? 'Add card' : 'Edit card'} onClose={onClose}>
      {isNew && <CardLookup onPick={applyLookup} />}

      <form onSubmit={submit}>
        {form.image && (
          <div className="form-image">
            <img src={form.image} alt="" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm((f) => ({ ...f, image: '' }))}>
              Remove image
            </button>
          </div>
        )}
        <div className="field">
          <label>Card name</label>
          <input
            className="input"
            placeholder="Charizard ex"
            value={form.name}
            onChange={set('name')}
          />
        </div>
        <div className="row-2">
          <div className="field">
            <label>Set</label>
            <input
              className="input"
              placeholder="Obsidian Flames"
              value={form.set}
              onChange={set('set')}
            />
          </div>
          <div className="field">
            <label>Card #</label>
            <input
              className="input"
              placeholder="125"
              value={form.number}
              onChange={set('number')}
            />
          </div>
        </div>
        <div className="field">
          <label>Condition</label>
          <select className="select" value={form.condition} onChange={set('condition')}>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="row-3">
          <div className="field">
            <label>Qty</label>
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min="0"
              value={form.quantity}
              onChange={set('quantity')}
            />
          </div>
          <div className="field">
            <label>Cost $</label>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={form.cost}
              onChange={set('cost')}
            />
          </div>
          <div className="field">
            <label>Ask $</label>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={form.price}
              onChange={set('price')}
            />
          </div>
        </div>

        {isNew && (
          <label className="toggle-row">
            <span>
              Bulk-add mode
              <br />
              <span style={{ color: 'var(--text-dim)', fontSize: '0.76rem' }}>
                Keep adding cards without closing
              </span>
            </span>
            <span className="switch">
              <input type="checkbox" checked={bulk} onChange={(e) => setBulk(e.target.checked)} />
              <span className="slider" />
            </span>
          </label>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {isNew && bulk ? 'Done' : 'Cancel'}
          </button>
          <button type="submit" className="btn btn-gold" disabled={!valid}>
            {isNew ? (bulk ? 'Save & add next' : 'Save') : 'Save changes'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function CardLookup({ onPick }) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState([])
  const [status, setStatus] = useState('idle') // idle | loading | done | error
  const [error, setError] = useState('')
  const [scanning, setScanning] = useState(false)
  const abortRef = useRef(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const run = async (e) => {
    e?.preventDefault()
    const q = term.trim()
    if (!q) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setStatus('loading')
    setError('')
    try {
      const cards = await searchCards(q, { signal: controller.signal })
      setResults(cards)
      setStatus('done')
    } catch (err) {
      if (err.name === 'AbortError') return
      setError(navigator.onLine ? 'Lookup failed. Enter the card manually below.' : 'Offline — enter the card manually below.')
      setStatus('error')
    }
  }

  return (
    <div className="lookup">
      {/* Plain div (not a nested <form>) so Enter triggers lookup, not the save form. */}
      <div className="lookup-search">
        <div className="searchbar" style={{ flex: 1, marginBottom: 0 }}>
          <SearchIcon />
          <input
            className="input"
            placeholder="Name, set, or number — e.g. Charizard #199"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && run(e)}
            autoComplete="off"
          />
        </div>
        <button type="button" className="btn btn-sm" onClick={run} disabled={status === 'loading'}>
          {status === 'loading' ? '…' : 'Search'}
        </button>
      </div>

      <button type="button" className="btn btn-ghost btn-block scan-cta" onClick={() => setScanning(true)}>
        📷 Scan a card with the camera
      </button>

      {scanning && (
        <CardScanner
          onClose={() => setScanning(false)}
          onPick={(r) => {
            onPick(r)
            setScanning(false)
          }}
        />
      )}

      {status === 'error' && <div className="lookup-msg error">{error}</div>}
      {status === 'done' && results.length === 0 && (
        <div className="lookup-msg">No matches — enter the card manually below.</div>
      )}

      {results.length > 0 && (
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
      <div className="lookup-divider">
        <span>or enter manually</span>
      </div>
    </div>
  )
}
