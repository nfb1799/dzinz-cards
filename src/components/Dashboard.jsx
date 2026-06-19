import { useMemo } from 'react'
import { useStore } from '../lib/store.jsx'
import { money, dateTime, time } from '../lib/format.js'
import { toCSV, downloadCSV, stamp } from '../lib/csv.js'
import { useToast } from './ui.jsx'

// One row per line item, so the CSV is analysis-friendly. Shared by the
// current show and by archived shows.
function transactionsToCSV(txns) {
  const rows = []
  for (const tx of txns) {
    for (const it of tx.items) {
      rows.push([
        new Date(tx.at).toISOString(),
        tx.id,
        it.name,
        it.set,
        it.condition,
        it.qty,
        it.price.toFixed(2),
        it.cost.toFixed(2),
        (it.price * it.qty).toFixed(2),
        ((it.price - it.cost) * it.qty).toFixed(2),
        tx.payment,
      ])
    }
  }
  return toCSV(
    ['timestamp', 'transaction_id', 'name', 'set', 'condition', 'qty', 'unit_price', 'unit_cost', 'line_total', 'line_profit', 'payment'],
    rows,
  )
}

export default function Dashboard() {
  const { transactions, inventory, archivedShows, newShow, deleteArchivedShow } = useStore()
  const [toast, showToast] = useToast()

  const m = useMemo(() => {
    let revenue = 0
    let cogs = 0
    let cash = 0
    let venmo = 0
    for (const tx of transactions) {
      revenue += tx.total
      cogs += tx.cost
      if (tx.payment === 'Cash') cash += tx.total
      else if (tx.payment === 'Venmo') venmo += tx.total
    }
    const profit = revenue - cogs
    const margin = revenue > 0 ? (profit / revenue) * 100 : 0
    return { revenue, cogs, profit, margin, cash, venmo }
  }, [transactions])

  const cashPct = m.revenue > 0 ? (m.cash / m.revenue) * 100 : 0

  const exportTransactions = () => {
    if (transactions.length === 0) return showToast('No transactions to export')
    downloadCSV(`dzinz-transactions-${stamp()}.csv`, transactionsToCSV(transactions))
    showToast('Transactions exported')
  }

  const exportInventory = () => {
    if (inventory.length === 0) return showToast('No inventory to export')
    const rows = inventory.map((c) => [
      c.name,
      c.set,
      c.number || '',
      c.condition,
      c.quantity,
      c.cost.toFixed(2),
      c.price.toFixed(2),
      (c.cost * c.quantity).toFixed(2),
      (c.price * c.quantity).toFixed(2),
      c.quantity <= 0 ? 'sold out' : 'in stock',
    ])
    const csv = toCSV(
      ['name', 'set', 'number', 'condition', 'quantity', 'unit_cost', 'asking_price', 'cost_basis_total', 'retail_total', 'status'],
      rows,
    )
    downloadCSV(`dzinz-inventory-${stamp()}.csv`, csv)
    showToast('Inventory exported')
  }

  const startNewShow = () => {
    if (transactions.length === 0) {
      newShow()
      return showToast('New show started')
    }
    if (
      confirm(
        `Start a new show?\n\nThis show's ${transactions.length} sale(s) will be archived (you can still view & export them below), and a fresh show begins. Inventory carries over.`,
      )
    ) {
      newShow()
      showToast('Show archived · new show started')
    }
  }

  const exportArchivedShow = (show) => {
    downloadCSV(
      `dzinz-show-${new Date(show.startedAt).toISOString().slice(0, 10)}-${show.id}.csv`,
      transactionsToCSV(show.transactions),
    )
    showToast('Show exported')
  }

  return (
    <div>
      <div className="section-head">
        <h2>Dashboard</h2>
        <button className="btn btn-ghost btn-sm" onClick={startNewShow}>
          ↻ New show
        </button>
      </div>

      <div className="stat-grid">
        <div className="stat span-2">
          <div className="label">Revenue · current show</div>
          <div className="value gold">{money(m.revenue)}</div>
          <div className="sub">
            {transactions.length} sale{transactions.length === 1 ? '' : 's'}
          </div>
        </div>
        <div className="stat">
          <div className="label">Cost of goods</div>
          <div className="value">{money(m.cogs)}</div>
        </div>
        <div className="stat">
          <div className="label">Gross profit</div>
          <div className="value green">{money(m.profit)}</div>
        </div>
        <div className="stat span-2">
          <div className="label">Profit margin</div>
          <div className="value">{m.margin.toFixed(1)}%</div>
        </div>
      </div>

      <div className="stat span-2" style={{ marginBottom: 14 }}>
        <div className="label">Payment breakdown</div>
        <div className="split-bar">
          <div className="cash" style={{ width: `${cashPct}%` }} />
          <div className="venmo" style={{ width: `${100 - cashPct}%` }} />
        </div>
        <div className="split-legend">
          <span>
            <span className="dot cash" />
            Cash {money(m.cash)}
          </span>
          <span>
            <span className="dot venmo" />
            Venmo {money(m.venmo)}
          </span>
        </div>
      </div>

      <div className="export-row">
        <button className="btn btn-sm" onClick={exportTransactions}>
          ⬇ Transactions CSV
        </button>
        <button className="btn btn-sm" onClick={exportInventory}>
          ⬇ Inventory CSV
        </button>
      </div>

      <div className="divider" />

      <p className="subhead">Transactions</p>
      {transactions.length === 0 ? (
        <div className="empty">No sales yet this show.</div>
      ) : (
        transactions.map((tx) => (
          <div key={tx.id} className="tx">
            <div className="tx-top">
              <span className="tx-total">{money(tx.total)}</span>
              <span className="tx-time" title={dateTime(tx.at)}>
                {time(tx.at)}
              </span>
            </div>
            <div className="tx-items">
              {tx.items.map((it, i) => (
                <div key={i}>
                  {it.qty}× {it.name} {it.set ? `(${it.set})` : ''} — {money(it.price * it.qty)}
                </div>
              ))}
            </div>
            <span className={'tx-pay ' + tx.payment}>{tx.payment}</span>
          </div>
        ))
      )}

      {archivedShows.length > 0 && (
        <>
          <div className="divider" />
          <p className="subhead">Past shows · {archivedShows.length}</p>
          {archivedShows.map((show) => (
            <div key={show.id} className="tx">
              <div className="tx-top">
                <span className="tx-total">{money(show.revenue)}</span>
                <span className="tx-time">{showDate(show)}</span>
              </div>
              <div className="tx-items">
                {show.count} sale{show.count === 1 ? '' : 's'} · profit{' '}
                {money(show.profit)} · cost {money(show.cost)}
              </div>
              <div className="card-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => exportArchivedShow(show)}>
                  ⬇ Export CSV
                </button>
                <button
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    if (confirm('Delete this archived show permanently?')) {
                      deleteArchivedShow(show.id)
                      showToast('Archived show deleted')
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </>
      )}
      {toast}
    </div>
  )
}

// Compact date (or date range) label for an archived show.
function showDate(show) {
  const start = new Date(show.startedAt)
  const end = new Date(show.endedAt)
  const d = (x) => x.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return d(start) === d(end) ? d(start) : `${d(start)} – ${d(end)}`
}
