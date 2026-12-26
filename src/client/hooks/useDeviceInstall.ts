import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'

export type InstallPlatform = 'ios' | 'android' | 'desktop'

/** Chrome/Edge fire this, but it is not part of the standard DOM lib types. */
export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DEFAULT_APK_URL = '/downloads/ironhouse.apk'

function safeApkUrl(raw: string | undefined): string {
  const trimmed = raw?.trim() || ''
  if (!trimmed) return DEFAULT_APK_URL
  if (trimmed.startsWith('/downloads/')) return trimmed
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:') return parsed.toString()
  } catch {
    // Reject invalid URLs and fall back to default relative path.
  }
  return DEFAULT_APK_URL
}

function detectPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'desktop'
  const ua = navigator.userAgent || ''
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'
  // iPadOS 13+ reports a desktop Mac user agent with touch points.
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}

function detectInstalled(): boolean {
  if (typeof window === 'undefined') return false
  try {
    if (Capacitor.isNativePlatform()) return true
  } catch {
    // Web-only fallback.
  }
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/* Global listener so `beforeinstallprompt` is captured even before visiting /profile. */
let deferredPrompt: BeforeInstallPromptEvent | null = null
let installedFlag = detectInstalled()
const listeners = new Set<() => void>()

function emit() {
  for (const fn of listeners) fn()
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    installedFlag = true
    emit()
  })
}

export function useDeviceInstall() {
  const [, setTick] = useState(0)

  useEffect(() => {
    const bump = () => setTick((t) => t + 1)
    listeners.add(bump)
    return () => {
      listeners.delete(bump)
    }
  }, [])

  const platform = detectPlatform()
  const isInstalled = installedFlag
  const canPromptPwa = Boolean(deferredPrompt)
  const apkUrl = safeApkUrl(import.meta.env.VITE_ANDROID_APK_URL as string | undefined)

  async function triggerDesktopInstall(): Promise<boolean> {
    if (!deferredPrompt) return false
    const prompt = deferredPrompt
    deferredPrompt = null
    emit()
    try {
      await prompt.prompt()
      const choice = await prompt.userChoice.catch(() => null)
      if (choice?.outcome === 'accepted') {
        installedFlag = true
        emit()
        return true
      }
    } catch {
      // Prompt dismissed or unsupported.
    }
    return false
  }

  return {
    platform,
    isInstalled,
    canPromptPwa,
    triggerDesktopInstall,
    apkUrl,
  }
}
