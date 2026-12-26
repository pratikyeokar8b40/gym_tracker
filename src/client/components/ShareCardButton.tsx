import { Share2 } from 'lucide-react'
import { GYM } from '../../shared/config'

type Props = {
  title: string
  stat: string
  subtitle: string
  label?: string
}

/**
 * Generates a dark-and-lime 1080×1920 Instagram Story / WhatsApp Status card
 * via HTML Canvas with IRONHOUSE branding and triggers Share or PNG download.
 */
export function ShareCardButton({ title, stat, subtitle, label = 'Share Card' }: Props) {
  async function generateAndShare() {
    const canvas = document.createElement('canvas')
    canvas.width = 1080
    canvas.height = 1920
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Background gradient (dark matte -> subtle lime vignette).
    ctx.fillStyle = '#09090b'
    ctx.fillRect(0, 0, 1080, 1920)
    const grad = ctx.createRadialGradient(540, 820, 60, 540, 820, 820)
    grad.addColorStop(0, 'rgba(163, 230, 53, 0.22)')
    grad.addColorStop(1, 'rgba(9, 9, 11, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 1080, 1920)

    // Accent top bar.
    ctx.fillStyle = '#a3e635'
    ctx.fillRect(100, 140, 140, 10)

    ctx.fillStyle = '#a3e635'
    ctx.font = '700 40px system-ui, sans-serif'
    ctx.fillText(title.toUpperCase(), 100, 230)

    ctx.fillStyle = '#ffffff'
    ctx.font = '800 180px system-ui, sans-serif'
    ctx.fillText(stat, 100, 920)

    ctx.fillStyle = '#d4d4d8'
    ctx.font = '500 54px system-ui, sans-serif'
    ctx.fillText(subtitle, 100, 1020)

    // Branding footer.
    ctx.strokeStyle = 'rgba(255,255,255,0.16)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(100, 1660)
    ctx.lineTo(980, 1660)
    ctx.stroke()

    ctx.fillStyle = '#a3e635'
    ctx.font = '800 52px system-ui, sans-serif'
    ctx.fillText(GYM.name, 100, 1745)
    ctx.fillStyle = '#a1a1aa'
    ctx.font = '500 34px system-ui, sans-serif'
    ctx.fillText(`${GYM.city} · ${GYM.tagline}`, 100, 1800)

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return
    const file = new File([blob], 'ironhouse-milestone.png', { type: 'image/png' })

    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: `${GYM.name} — ${title}` }).catch(() => undefined)
      return
    }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'ironhouse-milestone.png'
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  return (
    <button type="button" className="btn ghost small" onClick={() => void generateAndShare()}>
      <Share2 size={14} strokeWidth={1.6} aria-hidden="true" />
      {label}
    </button>
  )
}
