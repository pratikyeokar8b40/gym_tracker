import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, Search } from 'lucide-react'
import { navigate, send, useApp } from '../core'

type Command = {
  id: string
  label: string
  hint: string
  keywords: string
  run: () => void | Promise<void>
}

/**
 * Cmd/Ctrl + K palette. It lists the main pages and the few actions that are
 * worth reaching without the mouse. Esc closes it, arrows move, Enter runs.
 */
export function CommandMenu() {
  const { me } = useApp()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [done, setDone] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(
        (event.target as HTMLElement | null)?.tagName ?? '',
      )
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setDone('')
        setOpen((value) => !value)
        setQuery('')
        setActive(0)
        return
      }
      if (!open) return
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
      }
      if (typing && event.key !== 'Escape') return
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActive((value) => value + 1)
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActive((value) => Math.max(0, value - 1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    if (!open) return
    const id = window.setTimeout(() => inputRef.current?.focus(), 20)
    return () => window.clearTimeout(id)
  }, [open])

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => navigate(href)
    const list: Command[] = [
      { id: 'floor', label: 'Floor', hint: 'Who is in the gym now', keywords: 'home floor occupancy', run: go('/') },
      { id: 'library', label: 'Movement library', hint: '876 movements', keywords: 'exercises library movements', run: go('/library') },
      { id: 'roster', label: 'Roster', hint: '30-day standings', keywords: 'leaderboard rank roster points', run: go('/leaderboard') },
      { id: 'diet', label: 'Nutrition', hint: 'Targets, meals and custom dishes', keywords: 'diet food meals calories protein', run: go('/diet') },
      { id: 'log', label: 'My log', hint: 'Workouts, bodyweight and streak', keywords: 'me log workout progress', run: go('/me') },
    ]
    if (me?.role === 'admin')
      list.push({ id: 'admin', label: 'Member desk', hint: 'Members, floor and diet plans', keywords: 'admin staff members desk', run: go('/admin') })
    if (me?.active)
      list.push({
        id: 'checkin',
        label: me.inside ? 'You are already checked in' : 'Check in at the front desk',
        hint: me.inside ? 'Tap to open your log' : 'Adds a visit to your day',
        keywords: 'check in visit gym attendance',
        run: async () => {
          if (me.inside) {
            navigate('/me')
            return
          }
          await send('/api/me/checkin', 'POST')
          setDone('Checked in.')
          window.setTimeout(() => setOpen(false), 350)
        },
      })
    return list
  }, [me])

  const shown = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return commands
    return commands.filter((item) =>
      `${item.label} ${item.hint} ${item.keywords}`.toLowerCase().includes(term),
    )
  }, [commands, query])

  const index = Math.min(active, Math.max(0, shown.length - 1))

  function run(command: Command | undefined) {
    if (!command) return
    setOpen(false)
    void Promise.resolve(command.run()).catch(() => undefined)
  }

  if (!open) return null

  return (
    <div
      className="cmd-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false)
      }}
    >
      <div
        className="cmd-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Commands"
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            run(shown[index])
          }
        }}
      >
        <label className="cmd-search">
          <Search size={15} strokeWidth={1.6} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
            placeholder="Search pages and actions"
            aria-label="Search commands"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd>esc</kbd>
        </label>
        {done && (
          <p className="cmd-done" role="status">
            <CheckCircle2 size={14} strokeWidth={1.6} aria-hidden="true" />
            {done}
          </p>
        )}
        <ul className="cmd-list" role="listbox" aria-label="Commands">
          {shown.map((item, i) => (
            <li key={item.id} role="option" aria-selected={i === index}>
              <button
                type="button"
                className={`cmd-item${i === index ? ' on' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => run(item)}
              >
                <span className="cmd-text">
                  <strong>{item.label}</strong>
                  <em>{item.hint}</em>
                </span>
                <ArrowRight size={14} strokeWidth={1.6} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {!shown.length && <p className="cmd-empty">Nothing matches that.</p>}
        <p className="cmd-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>↵</kbd> open
          </span>
        </p>
      </div>
    </div>
  )
}
