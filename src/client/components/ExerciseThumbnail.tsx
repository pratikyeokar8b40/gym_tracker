import { useEffect, useState } from 'react'

const initials = (name: string) =>
  name
    .split(/[\s/-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('')

/**
 * Jefit-style movement thumbnail: the demo GIF when one is known, otherwise a
 * lime tile with the movement's initials. The tile keeps every list scannable
 * on a phone even when the CDN is unreachable or the app is offline.
 */
export function ExerciseThumbnail({
  name,
  gifUrl,
  muscle,
  size = 'md',
}: {
  name: string
  gifUrl?: string | null
  muscle?: string | null
  size?: 'sm' | 'md' | 'lg'
}) {
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    setBroken(false)
  }, [gifUrl])

  return (
    <span className={`ex-thumb ${size}`} aria-hidden="true">
      {gifUrl && !broken ? (
        <img
          src={gifUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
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
