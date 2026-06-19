import { useState } from 'react'
import Inventory from './components/Inventory.jsx'
import Dashboard from './components/Dashboard.jsx'
import { useStore } from './lib/store.jsx'

const TABS = [
  { id: 'inventory', label: 'Inventory', icon: BoxIcon },
  { id: 'dashboard', label: 'Dashboard', icon: ChartIcon },
]

export default function App() {
  const [tab, setTab] = useState('inventory')
  const { inventory } = useStore()
  const cardCount = inventory.reduce((n, c) => n + c.quantity, 0)

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-d">D</span>ZINZ <span className="brand-thin">CARDS</span>
        </div>
        <div className="topbar-meta">{cardCount} cards in stock</div>
      </header>

      <main className="content">
        {tab === 'inventory' && <Inventory />}
        {tab === 'dashboard' && <Dashboard />}
      </main>

      <nav className="tabbar">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={'tab' + (tab === id ? ' tab-active' : '')}
            onClick={() => setTab(id)}
            aria-label={label}
            aria-current={tab === id}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

function BoxIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 2 3 6.5V17.5L12 22l9-4.5v-11L12 2Zm0 2.3 6.2 3.1L12 10.5 5.8 7.4 12 4.3ZM5 9.1l6 3v7.4l-6-3V9.1Zm14 0v7.4l-6 3v-7.4l6-3Z"
      />
    </svg>
  )
}
function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path fill="currentColor" d="M4 13h3v8H4v-8Zm6.5-7h3v15h-3V6ZM17 9h3v12h-3V9Z" />
    </svg>
  )
}
