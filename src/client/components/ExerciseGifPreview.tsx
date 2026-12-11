import { useEffect, useMemo, useState } from 'react'

const initials = (name: string) =>
  name
    .split(/[\s/-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('')

export type ExerciseGifPreviewProps = {
  name: string
  gifUrl?: string | null
  fallbackImages?: string[]
  muscle?: string | null
  size?: 'sm' | 'md' | 'lg' | 'xl'
  loading?: 'lazy' | 'eager'
  className?: string
  alt?: string
}

/**
 * Animated exercise GIF preview with lazy loading, smooth fade-in, and
 * automatic multi-repo fallback (`gifUrl` -> pose stills -> clean initials tile).
 */
export function ExerciseGifPreview({
  name,
  gifUrl,
  fallbackImages = [],
  muscle,
  size = 'md',
  loading = 'lazy',
  className,
  alt = '',
}: ExerciseGifPreviewProps) {
  const candidates = useMemo(() => {
    const seen = new Set<string>()
    const list: string[] = []
    for (const url of [gifUrl, ...fallbackImages]) {
      const clean = (url ?? '').trim()
      if (!clean || seen.has(clean)) continue
      seen.add(clean)
      list.push(clean)
    }
    return list
  }, [gifUrl, fallbackImages])

  const [idx, setIdx] = useState(0)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setIdx(0)
    setReady(false)
  }, [candidates.join('|')])

  const activeSrc = idx < candidates.length ? candidates[idx] : null

  return (
    <span
      className={`ex-thumb ex-gif-preview ${size}${className ? ` ${className}` : ''}`}
      aria-hidden={alt === '' ? true : undefined}
    >
      {activeSrc ? (
        <img
          key={activeSrc}
          src={activeSrc}
          alt={alt}
          loading={loading}
          decoding="async"
          className={ready ? 'ex-gif-img ready' : 'ex-gif-img'}
          onLoad={() => setReady(true)}
          onError={() => {
            setReady(false)
            setIdx((prev) => prev + 1)
          }}
        />
      ) : (
        <span className="ex-thumb-fallback">
          <strong>{initials(name)}</strong>
          {muscle && <em>{muscle}</em>}
        </span>
      )}
    </span>
  )
}
