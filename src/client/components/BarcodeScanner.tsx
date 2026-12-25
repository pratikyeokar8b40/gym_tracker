import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, Square } from 'lucide-react'
import type { IScannerControls } from '@zxing/browser'

type Props = {
  onDetected: (code: string) => void
  onError?: (message: string) => void
  autoStart?: boolean
}

type BarcodeDetectorHit = { rawValue?: string }
type NativeBarcodeDetector = {
  detect: (source: HTMLVideoElement | HTMLImageElement | ImageBitmap) => Promise<BarcodeDetectorHit[]>
}
type BarcodeDetectorCtor = {
  new (opts?: { formats?: string[] }): NativeBarcodeDetector
  getSupportedFormats?: () => Promise<string[]>
}

const FOOD_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf']

async function getNativeDetector(): Promise<NativeBarcodeDetector | null> {
  const win = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
  if (typeof win.BarcodeDetector !== 'function') return null
  try {
    if (typeof win.BarcodeDetector.getSupportedFormats === 'function') {
      const supported = await win.BarcodeDetector.getSupportedFormats()
      if (!supported.includes('ean_13') && !supported.includes('code_128')) {
        return null
      }
    }
    return new win.BarcodeDetector({ formats: FOOD_FORMATS })
  } catch {
    return null
  }
}

export function BarcodeScanner({ onDetected, onError, autoStart = false }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const controlsRef = useRef<IScannerControls | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const activeRef = useRef(false)
  const lastSeenRef = useRef<{ code: string; at: number }>({ code: '', at: 0 })

  const [scanning, setScanning] = useState(false)
  const [starting, setStarting] = useState(false)
  const [statusNote, setStatusNote] = useState('')

  const stopCamera = useCallback(() => {
    activeRef.current = false
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (controlsRef.current) {
      try {
        controlsRef.current.stop()
      } catch {
        // ignore stop errors
      }
      controlsRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop()
        } catch {
          // ignore track errors
        }
      }
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setScanning(false)
    setStarting(false)
  }, [])

  const emitCode = useCallback(
    (rawValue: string) => {
      const clean = rawValue.replace(/\D/g, '')
      if (clean.length < 6 || clean.length > 14) return false
      const now = Date.now()
      if (lastSeenRef.current.code === clean && now - lastSeenRef.current.at < 2000) {
        return false
      }
      lastSeenRef.current = { code: clean, at: now }
      stopCamera()
      setStatusNote(`Scanned barcode ${clean}`)
      onDetected(clean)
      return true
    },
    [onDetected, stopCamera],
  )

  const startCamera = useCallback(async () => {
    if (activeRef.current) return
    if (!navigator.mediaDevices?.getUserMedia) {
      const msg = 'Live camera is unavailable in this browser. Use Scan Photo or enter digits.'
      setStatusNote(msg)
      onError?.(msg)
      return
    }
    stopCamera()
    activeRef.current = true
    setStarting(true)
    setStatusNote('Starting rear camera...')

    try {
      const native = await getNativeDetector()
      if (native && videoRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
        if (!activeRef.current || !videoRef.current) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        setStarting(false)
        setScanning(true)
        setStatusNote('Point camera at the product barcode')

        let busyDetect = false
        const tick = () => {
          if (!activeRef.current || !videoRef.current) return
          if (!busyDetect && videoRef.current.readyState >= 2) {
            busyDetect = true
            native
              .detect(videoRef.current)
              .then((hits) => {
                if (!activeRef.current) return
                for (const hit of hits) {
                  if (hit.rawValue && emitCode(hit.rawValue)) return
                }
              })
              .catch(() => {
                // ignore frame decode error
              })
              .finally(() => {
                busyDetect = false
              })
          }
          rafRef.current = window.requestAnimationFrame(tick)
        }
        rafRef.current = window.requestAnimationFrame(tick)
        return
      }

      const { BrowserMultiFormatReader } = await import('@zxing/browser')
      if (!activeRef.current || !videoRef.current) return
      const reader = new BrowserMultiFormatReader()
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } }, audio: false },
        videoRef.current,
        (result) => {
          if (!activeRef.current || !result) return
          emitCode(result.getText())
        },
      )
      if (!activeRef.current) {
        controls.stop()
        return
      }
      controlsRef.current = controls
      setStarting(false)
      setScanning(true)
      setStatusNote('Point camera at the product barcode')
    } catch (err) {
      stopCamera()
      const msg =
        err instanceof Error && /permission|denied|notallowed/i.test(err.name + err.message)
          ? 'Camera permission denied. Allow camera access or use Scan Photo / manual digits.'
          : 'Could not open camera. Try Scan Photo or enter the barcode digits.'
      setStatusNote(msg)
      onError?.(msg)
    }
  }, [emitCode, onError, stopCamera])

  async function scanPhoto(file: File | undefined) {
    if (!file) return
    setStatusNote('Reading barcode from photo...')
    const objectUrl = URL.createObjectURL(file)
    try {
      const native = await getNativeDetector()
      if (native) {
        const img = new Image()
        img.src = objectUrl
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('Image load failed'))
        })
        const hits = await native.detect(img)
        for (const hit of hits) {
          if (hit.rawValue && emitCode(hit.rawValue)) return
        }
      }
      const { BrowserMultiFormatReader } = await import('@zxing/browser')
      const reader = new BrowserMultiFormatReader()
      const result = await reader.decodeFromImageUrl(objectUrl)
      if (result && emitCode(result.getText())) return
      setStatusNote('No barcode detected in that photo. Try a sharper angle or type the digits.')
    } catch {
      setStatusNote('Could not detect a barcode in that photo. Try closer lighting or type the digits.')
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  }

  useEffect(() => {
    if (autoStart) void startCamera()
    return () => {
      stopCamera()
    }
  }, [autoStart, startCamera, stopCamera])

  return (
    <div className="barcode-scanner-box">
      <div className={`barcode-viewport${scanning || starting ? ' live' : ''}`}>
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="barcode-video"
          aria-label="Live barcode camera viewfinder"
        />
        {scanning && (
          <div className="barcode-reticle" aria-hidden="true">
            <span className="barcode-laser" />
          </div>
        )}
        {!scanning && !starting && (
          <div className="barcode-idle">
            <Camera size={24} strokeWidth={1.6} aria-hidden="true" />
            <span>Tap Start Camera or snap a barcode photo</span>
          </div>
        )}
      </div>

      <div className="barcode-scanner-actions">
        {scanning || starting ? (
          <button type="button" className="btn ghost" onClick={stopCamera}>
            <Square size={14} strokeWidth={1.8} aria-hidden="true" />
            Stop Camera
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => void startCamera()}>
            <Camera size={15} strokeWidth={1.8} aria-hidden="true" />
            Start Camera Scan
          </button>
        )}
        <button
          type="button"
          className="btn ghost"
          onClick={() => fileInputRef.current?.click()}
        >
          <ImagePlus size={15} strokeWidth={1.8} aria-hidden="true" />
          Scan Photo
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            void scanPhoto(file)
          }}
        />
      </div>

      {statusNote && <p className="barcode-status muted small">{statusNote}</p>}
    </div>
  )
}
