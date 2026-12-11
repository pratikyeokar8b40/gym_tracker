import { useEffect, useMemo, useRef, useState } from 'react'

const initials = (name: string) =>
  name
    .split(/[\s/-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('')

function captureImageFrame(img: HTMLImageElement): string | null {
  if (!img.complete || img.naturalWidth <= 0) return null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

export type ExerciseGifPreviewProps = {
  name: string
  gifUrl?: string | null
  fallbackImages?: string[]
  muscle?: string | null
  size?: 'sm' | 'md' | 'lg' | 'xl'
  loading?: 'lazy' | 'eager'
  paused?: boolean
  className?: string
  alt?: string
}

/**
 * Animated exercise GIF preview from `hasaneyldrm/exercises-dataset` with
 * lazy loading, smooth fade-in, and true in-frame canvas Play/Pause support.
 */
export function ExerciseGifPreview({
  name,
  gifUrl,
  fallbackImages = [],
  muscle,
  size = 'md',
  loading = 'lazy',
  paused = false,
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
  const [frozenFrame, setFrozenFrame] = useState<string | null>(null)
  const [inView, setInView] = useState(false)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const boxRef = useRef<HTMLSpanElement | null>(null)

  // A movement GIF only downloads and plays once it is near the screen. The
  // 120px margin starts the load just before the card scrolls into view, and
  // it then plays on its own, with no tap needed.
  useEffect(() => {
    const box = boxRef.current
    if (!box || typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true)
          observer.disconnect()
        }
      },
      { rootMargin: '120px 0px' },
    )
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  // A safety net for a webview that never reports an intersection. It only
  // starts a download for a tile that is on screen right now, so a long
  // library list does not fetch every GIF in one go.
  useEffect(() => {
    if (inView) return
    const timer = setTimeout(() => {
      const rect = boxRef.current?.getBoundingClientRect()
      if (!rect) return
      const onScreen =
        rect.bottom > -200 &&
        rect.top < window.innerHeight + 200 &&
        rect.right > 0 &&
        rect.left < window.innerWidth
      if (onScreen) setInView(true)
    }, 2000)
    return () => clearTimeout(timer)
  }, [inView])

  const candidatesKey = candidates.join('|')
  useEffect(() => {
    setIdx(0)
    setReady(false)
    setFrozenFrame(null)
  }, [candidatesKey])

  const activeSrc = inView && idx < candidates.length ? candidates[idx] : null

  // Freeze the live animated GIF frame onto canvas when paused; if paused on
  // initial mount before decode finishes, capture frame 0 from the GIF URL.
  useEffect(() => {
    if (!paused || !inView) {
      setFrozenFrame(null)
      return
    }
    if (imgRef.current) {
      const captured = captureImageFrame(imgRef.current)
      if (captured) {
        setFrozenFrame(captured)
        return
      }
    }
    if (!activeSrc) return
    let live = true
    const probe = new Image()
    if (activeSrc.startsWith('http')) probe.crossOrigin = 'anonymous'
    probe.onload = () => {
      if (!live) return
      const captured = captureImageFrame(probe)
      if (captured) setFrozenFrame(captured)
    }
    probe.src = activeSrc
    return () => {
      live = false
    }
  }, [paused, inView, activeSrc])

  const displaySrc = paused ? frozenFrame : activeSrc

  return (
    <span
      ref={boxRef}
      className={`ex-thumb ex-gif-preview ${size}${paused ? ' paused' : ''}${ready ? ' ready' : ''}${className ? ` ${className}` : ''}`}
      aria-hidden={alt === '' ? true : undefined}
    >
      {/* Initials sit under the image, so the box is never empty. */}
      <span className="ex-thumb-fallback" aria-hidden="true">
        <strong>{initials(name)}</strong>
        {muscle && <em>{muscle}</em>}
      </span>
      {displaySrc ? (
        <img
          ref={paused ? undefined : imgRef}
          key={`${activeSrc}-${paused ? 'paused' : 'play'}`}
          src={displaySrc}
          alt={alt}
          loading={loading}
          decoding="async"
          crossOrigin={displaySrc.startsWith('http') ? 'anonymous' : undefined}
          className={ready || paused ? 'ex-gif-img ready' : 'ex-gif-img'}
          onLoad={() => setReady(true)}
          onError={() => {
            if (paused) return
            setReady(false)
            setIdx((prev) => prev + 1)
          }}
        />
      ) : (
        activeSrc && (
          <img
            src={activeSrc}
            alt={alt}
            loading={loading}
            decoding="async"
            className="ex-gif-img ready"
          />
        )
      )}
      {activeSrc && !ready && !paused && (
        /* A soft blurred wash covers the tile until the movement image decodes.
           It leaves the DOM on load, so a slow fade can never hide the GIF. */
        <span className="ex-gif-wash" aria-hidden="true" />
      )}
    </span>
  )
}
