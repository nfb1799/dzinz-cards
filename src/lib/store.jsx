import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { load, save, uid } from './storage.js'

const StoreContext = createContext(null)

// --- localStorage-backed state hook -----------------------------------------
function usePersistentState(key, fallback) {
  const [value, setValue] = useState(() => load(key, fallback))
  useEffect(() => {
    save(key, value)
  }, [key, value])
  return [value, setValue]
}

export function StoreProvider({ children }) {
  const [inventory, setInventory] = usePersistentState('inventory', [])
  const [transactions, setTransactions] = usePersistentState('transactions', [])
  const [showStartedAt, setShowStartedAt] = usePersistentState('showStartedAt', Date.now())
  // Completed shows, newest first. Kept in localStorage until a real backend
  // exists to sync them to.
  const [archivedShows, setArchivedShows] = usePersistentState('archivedShows', [])

  // --- Inventory -------------------------------------------------------------
  const addCard = useCallback(
    (card) => {
      const created = {
        id: uid(),
        name: card.name.trim(),
        set: card.set.trim(),
        number: (card.number || '').toString().trim(),
        image: card.image || '',
        condition: card.condition || 'NM',
        quantity: Number(card.quantity) || 0,
        cost: Number(card.cost) || 0,
        price: Number(card.price) || 0,
      }
      setInventory((prev) => [created, ...prev])
      return created
    },
    [setInventory],
  )

  const updateCard = useCallback(
    (id, patch) => {
      setInventory((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                ...patch,
                name: (patch.name ?? c.name).toString().trim(),
                set: (patch.set ?? c.set).toString().trim(),
                number: (patch.number ?? c.number ?? '').toString().trim(),
                quantity: patch.quantity != null ? Number(patch.quantity) : c.quantity,
                cost: patch.cost != null ? Number(patch.cost) : c.cost,
                price: patch.price != null ? Number(patch.price) : c.price,
              }
            : c,
        ),
      )
    },
    [setInventory],
  )

  const deleteCard = useCallback(
    (id) => setInventory((prev) => prev.filter((c) => c.id !== id)),
    [setInventory],
  )

  // --- Sales -----------------------------------------------------------------
  // cart: [{ cardId, qty, price }] — price is the final (possibly haggled) unit price.
  const recordSale = useCallback(
    (cart, payment) => {
      const items = []
      let total = 0
      let cost = 0
      for (const line of cart) {
        const card = inventory.find((c) => c.id === line.cardId)
        if (!card) continue
        const qty = Math.min(line.qty, card.quantity)
        if (qty <= 0) continue
        const unit = Number(line.price)
        items.push({
          cardId: card.id,
          name: card.name,
          set: card.set,
          condition: card.condition,
          qty,
          price: unit,
          cost: card.cost,
        })
        total += unit * qty
        cost += card.cost * qty
      }
      if (items.length === 0) return null

      // Deduct sold quantities from inventory.
      setInventory((prev) =>
        prev.map((c) => {
          const sold = items
            .filter((i) => i.cardId === c.id)
            .reduce((n, i) => n + i.qty, 0)
          return sold ? { ...c, quantity: Math.max(0, c.quantity - sold) } : c
        }),
      )

      const tx = {
        id: uid(),
        at: Date.now(),
        items,
        total,
        cost,
        profit: total - cost,
        payment,
      }
      setTransactions((prev) => [tx, ...prev])
      return tx
    },
    [inventory, setInventory, setTransactions],
  )

  // Archive the current show (so nothing is lost), then start a fresh one.
  // Inventory carries over untouched. Returns the archived show, or null if
  // there were no transactions to archive.
  const newShow = useCallback(() => {
    let archived = null
    if (transactions.length > 0) {
      const revenue = transactions.reduce((n, t) => n + t.total, 0)
      const cost = transactions.reduce((n, t) => n + t.cost, 0)
      archived = {
        id: uid(),
        startedAt: showStartedAt,
        endedAt: Date.now(),
        transactions,
        revenue,
        cost,
        profit: revenue - cost,
        count: transactions.length,
      }
      setArchivedShows((prev) => [archived, ...prev])
    }
    setTransactions([])
    setShowStartedAt(Date.now())
    return archived
  }, [transactions, showStartedAt, setArchivedShows, setTransactions, setShowStartedAt])

  const deleteArchivedShow = useCallback(
    (id) => setArchivedShows((prev) => prev.filter((s) => s.id !== id)),
    [setArchivedShows],
  )

  const value = useMemo(
    () => ({
      inventory,
      transactions,
      showStartedAt,
      archivedShows,
      addCard,
      updateCard,
      deleteCard,
      recordSale,
      newShow,
      deleteArchivedShow,
    }),
    [
      inventory,
      transactions,
      showStartedAt,
      archivedShows,
      addCard,
      updateCard,
      deleteCard,
      recordSale,
      newShow,
      deleteArchivedShow,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}
