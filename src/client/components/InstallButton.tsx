import { useState } from 'react'
import { Download, Share, X } from 'lucide-react'
import { useDeviceInstall } from '../hooks/useDeviceInstall'

/**
 * Header Install button synced with the global `useDeviceInstall` hook.
 * Automatically hidden when the app is already installed.
 */
export function InstallButton() {
  const { platform, isInstalled, canPromptPwa, triggerDesktopInstall, apkUrl } =
    useDeviceInstall()
  const [showHelp, setShowHelp] = useState(false)

  if (isInstalled) return null

  async function handleClick() {
    if (canPromptPwa) {
      await triggerDesktopInstall()
      return
    }
    if (platform === 'android') {
      const a = document.createElement('a')
      a.href = apkUrl
      a.download = 'IRONHOUSE.apk'
      a.click()
      return
    }
    setShowHelp(true)
  }

  return (
    <>
      <button
        type="button"
        className="btn ghost small install-btn"
        onClick={() => void handleClick()}
        title="Install IRONHOUSE on this device"
      >
        <Download size={14} strokeWidth={1.6} aria-hidden="true" />
        <span>Install</span>
      </button>

      {showHelp && (
        <div
          className="picker-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Install IRONHOUSE"
          onClick={() => setShowHelp(false)}
        >
          <div className="picker" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <header className="picker-head">
              <div>
                <span className="eyebrow">Add to Home Screen</span>
                <h2>Install IRONHOUSE</h2>
              </div>
              <button
                type="button"
                className="btn ghost small icon"
                onClick={() => setShowHelp(false)}
                aria-label="Close install instructions"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </header>

            {platform === 'ios' ? (
              <ol style={{ margin: '8px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
                <li>
                  Tap the <strong>Share</strong> icon{' '}
                  <Share size={13} aria-hidden="true" style={{ verticalAlign: -2 }} />{' '}
                  (square with upward arrow) in your browser toolbar.
                </li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Keep <strong>Open as Web App</strong> on and tap <strong>Add</strong>.</li>
              </ol>
            ) : (
              <p className="muted" style={{ margin: '8px 0 0' }}>
                Click the install icon in your browser&apos;s address bar, or use File → Add to Dock in Safari.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
