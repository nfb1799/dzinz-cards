// Thin, defensive wrapper around localStorage. Everything is namespaced so the
// app can share an origin with other tools without key collisions.
const PREFIX = 'dzinz:'

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (raw == null) return fallback
    return JSON.parse(raw)
  } catch {
    // Corrupt JSON or storage disabled — fall back rather than crash the app.
    return fallback
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Quota exceeded or private-mode storage — nothing we can do, keep running.
  }
}

// Short, collision-resistant id without pulling in a uuid dependency.
export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}
