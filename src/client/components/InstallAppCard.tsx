import { useState } from 'react'
import { CheckCircle2, Download, Monitor, Share, Smartphone, X } from 'lucide-react'
import { useDeviceInstall } from '../hooks/useDeviceInstall'

/**
 * Platform-specific INSTALL IRONHOUSE card inside the ME (/profile) section.
 * Shows only the option matching the user's current device (Android APK, iOS
 * Home Screen shortcut guide, or Desktop PWA prompt).
 */
export function InstallAppCard() {
  const { platform, isInstalled, canPromptPwa, triggerDesktopInstall, apkUrl } =
    useDeviceInstall()
  const [showIosModal, setShowIosModal] = useState(false)
  const [showDesktopHelp, setShowDesktopHelp] = useState(false)

  async function handleDesktopClick() {
    if (canPromptPwa) {
      await triggerDesktopInstall()
      return
    }
    setShowDesktopHelp((prev) => !prev)
  }

  return (
    <section
      className="panel"
      style={{
        background: '#111315',
        borderColor: 'var(--line-strong)',
        width: '100%',
        minWidth: 0,
      }}
    >
      <div className="section-head tight">
        <div style={{ minWidth: 0 }}>
          <span className="eyebrow">Install IRONHOUSE</span>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
            {platform === 'desktop' ? (
              <Monitor size={17} strokeWidth={1.6} aria-hidden="true" />
            ) : (
              <Smartphone size={17} strokeWidth={1.6} aria-hidden="true" />
            )}
            {isInstalled
              ? 'App ready'
              : platform === 'android'
                ? 'Android App (APK)'
                : platform === 'ios'
                  ? 'iOS Home Screen App'
                  : 'Desktop App'}
          </h2>
        </div>
        {isInstalled && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.04em',
              color: '#9EF01A',
              background: 'rgba(158, 240, 26, 0.12)',
              border: '1px solid rgba(158, 240, 26, 0.3)',
              whiteSpace: 'nowrap',
            }}
          >
            <CheckCircle2 size={12} aria-hidden="true" />
            INSTALLED ON THIS DEVICE
          </span>
        )}
      </div>

      {!isInstalled && platform === 'android' && (
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <a
              href={apkUrl}
              download="IRONHOUSE.apk"
              className="btn"
              style={{
                background: '#9EF01A',
                color: '#090A0B',
                minHeight: 44,
                fontWeight: 700,
              }}
            >
              <Download size={15} strokeWidth={1.8} aria-hidden="true" />
              Download &amp; Install APK
            </a>
            {canPromptPwa && (
              <button
                type="button"
                className="link small"
                onClick={() => void triggerDesktopInstall()}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
              >
                Or install lightweight Web App
              </button>
            )}
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            Tap the downloaded file to install. Allow &apos;Install unknown apps&apos; if prompted.
          </p>
        </div>
      )}

      {!isInstalled && platform === 'ios' && (
        <div style={{ display: 'grid', gap: 10 }}>
          <button
            type="button"
            className="btn"
            onClick={() => setShowIosModal(true)}
            style={{
              background: '#9EF01A',
              color: '#090A0B',
              minHeight: 44,
              fontWeight: 700,
              justifySelf: 'start',
            }}
          >
            <Share size={15} strokeWidth={1.8} aria-hidden="true" />
            Install Shortcut on iOS
          </button>
          <p className="muted small" style={{ margin: 0 }}>
            Add IRONHOUSE to your Home Screen for full-screen access in one tap.
          </p>
        </div>
      )}

      {!isInstalled && platform === 'desktop' && (
        <div style={{ display: 'grid', gap: 10 }}>
          <button
            type="button"
            className="btn"
            onClick={() => void handleDesktopClick()}
            style={{
              background: '#9EF01A',
              color: '#090A0B',
              minHeight: 44,
              fontWeight: 700,
              justifySelf: 'start',
            }}
          >
            <Download size={15} strokeWidth={1.8} aria-hidden="true" />
            Install on Desktop
          </button>
          {showDesktopHelp && !canPromptPwa && (
            <p className="notice small" style={{ margin: 0 }}>
              Click the install icon in your browser&apos;s address bar, or use File → Add to Dock in Safari.
            </p>
          )}
        </div>
      )}

      {showIosModal && (
        <div
          className="picker-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Install IRONHOUSE on iOS"
          onClick={() => setShowIosModal(false)}
        >
          <div
            className="picker"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 420,
              background: '#111315',
              borderColor: 'rgba(158, 240, 26, 0.3)',
            }}
          >
            <header className="picker-head">
              <div>
                <span className="eyebrow" style={{ color: '#9EF01A' }}>iOS Shortcut</span>
                <h2>Add to Home Screen</h2>
              </div>
              <button
                type="button"
                className="btn ghost small icon"
                onClick={() => setShowIosModal(false)}
                aria-label="Close iOS instructions"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </header>
            <ol style={{ margin: '10px 0 0', paddingLeft: 20, lineHeight: 1.75 }}>
              <li>
                Tap the <strong>Share</strong> icon{' '}
                <Share size={13} aria-hidden="true" style={{ verticalAlign: -2, color: '#9EF01A' }} />{' '}
                (square with upward arrow) in your browser toolbar.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Keep <strong>Open as Web App</strong> on and tap <strong>Add</strong>.
              </li>
            </ol>
            <button
              type="button"
              className="btn"
              onClick={() => setShowIosModal(false)}
              style={{
                marginTop: 14,
                width: '100%',
                minHeight: 44,
                background: '#9EF01A',
                color: '#090A0B',
                fontWeight: 700,
              }}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
