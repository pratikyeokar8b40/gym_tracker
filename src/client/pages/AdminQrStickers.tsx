import { useState } from 'react'
import { Printer, QrCode } from 'lucide-react'
import { GYM } from '../../shared/config'
import { useCatalog } from '../catalog'
import { searchExercises } from '../exerciseSearch'

export function AdminQrStickers() {
  const catalog = useCatalog()
  const [query, setQuery] = useState('lat pulldown')
  const [selected, setSelected] = useState<Array<{ id: string; name: string }>>([])

  const all = catalog ? Array.from(catalog.values()) : []
  const matches = query.trim() ? searchExercises(all, query).items.slice(0, 6) : []

  function addSticker(id: string, name: string) {
    setSelected((prev) => (prev.some((s) => s.id === id) ? prev : [...prev, { id, name }]))
  }

  function removeSticker(id: string) {
    setSelected((prev) => prev.filter((s) => s.id !== id))
  }

  return (
    <section className="panel">
      <div className="section-head tight">
        <div>
          <h2>Machine QR Stickers</h2>
          <span className="muted small">
            Print deep-link stickers (<code>/m/&lt;id&gt;</code>) for instant zero-AI form GIF lookup.
          </span>
        </div>
        <button
          type="button"
          className="btn ghost small"
          disabled={selected.length === 0}
          onClick={() => window.print()}
        >
          <Printer size={14} strokeWidth={1.5} aria-hidden="true" />
          Print Sheet ({selected.length})
        </button>
      </div>

      <input
        className="input"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search machine / exercise to add sticker"
        aria-label="Search exercises for QR stickers"
        style={{ marginBottom: 10 }}
      />

      {matches.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {matches.map((ex) => (
            <button
              key={ex.id}
              type="button"
              className="chip-btn"
              onClick={() => addSticker(ex.id, ex.name)}
            >
              + {ex.name}
            </button>
          ))}
        </div>
      )}

      {selected.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
            gap: 10,
          }}
        >
          {selected.map((s) => {
            const url = `${window.location.origin}/m/${encodeURIComponent(s.id)}`
            return (
              <div
                key={s.id}
                style={{
                  border: '1px solid var(--line)',
                  borderRadius: 10,
                  padding: 12,
                  textAlign: 'center',
                }}
              >
                <QrCode size={42} strokeWidth={1.4} aria-hidden="true" />
                <div style={{ fontWeight: 700, fontSize: 13, marginTop: 6 }}>{s.name}</div>
                <div className="muted small" style={{ fontSize: 11, wordBreak: 'break-all' }}>
                  {url}
                </div>
                <div className="eyebrow" style={{ marginTop: 6 }}>{GYM.name}</div>
                <button
                  type="button"
                  className="btn ghost small"
                  style={{ marginTop: 6 }}
                  onClick={() => removeSticker(s.id)}
                >
                  Remove
                </button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
