import { APP_RELEASE, type AppVersionInfo } from '../shared/appVersion'
import { apiUrl, isNative } from './native'

export type InstalledBuildInfo = {
  build: number
  version: string
}

let cachedInstalled: Promise<InstalledBuildInfo | null> | null = null
let forcedUpdate: AppVersionInfo | null = null
const listeners = new Set<(info: AppVersionInfo | null) => void>()

function emit(info: AppVersionInfo | null) {
  forcedUpdate = info
  for (const listener of listeners) listener(info)
}

export function subscribeAppUpdate(
  listener: (info: AppVersionInfo | null) => void,
): () => void {
  listeners.add(listener)
  listener(forcedUpdate)
  return () => {
    listeners.delete(listener)
  }
}

export function triggerForcedUpdate(info: AppVersionInfo) {
  emit({ ...info, forceUpdate: true, updateRequired: true })
}

export function clearForcedUpdate() {
  if (forcedUpdate !== null) emit(null)
}

/**
 * Reads the installed Android APK's versionCode and versionName via Capacitor's
 * App plugin, caching the result for all subsequent API headers and checks.
 */
export function getInstalledAppBuild(): Promise<InstalledBuildInfo | null> {
  if (!isNative()) return Promise.resolve(null)
  if (!cachedInstalled) {
    cachedInstalled = import('@capacitor/app')
      .then(({ App }) => App.getInfo())
      .then((info) => {
        const parsed = Number.parseInt(String(info.build ?? ''), 10)
        return {
          build:
            Number.isFinite(parsed) && parsed > 0
              ? parsed
              : APP_RELEASE.versionCode,
          version: info.version || APP_RELEASE.versionName,
        }
      })
      .catch(() => ({
        build: APP_RELEASE.versionCode,
        version: APP_RELEASE.versionName,
      }))
  }
  return cachedInstalled
}

export async function nativeVersionHeaders(): Promise<Record<string, string>> {
  const installed = await getInstalledAppBuild()
  if (!installed) return {}
  return {
    'X-App-Platform': 'android',
    'X-App-Build': String(installed.build),
  }
}

/**
 * Queries the Worker's `/api/app-version` endpoint when running inside the
 * packaged Android APK. Triggers a blocking update prompt whenever the installed
 * build is older than `minBuild`.
 */
export async function checkForAppUpdate(): Promise<AppVersionInfo | null> {
  const installed = await getInstalledAppBuild()
  if (!installed) return null
  try {
    const headers = await nativeVersionHeaders()
    const response = await fetch(
      `${apiUrl('/api/app-version')}?build=${encodeURIComponent(String(installed.build))}`,
      {
        headers: {
          Accept: 'application/json',
          ...headers,
        },
        cache: 'no-store',
      },
    )
    if (!response.ok) return null
    const info = (await response.json()) as AppVersionInfo
    if (info.updateRequired || installed.build < info.minBuild) {
      triggerForcedUpdate(info)
    } else {
      clearForcedUpdate()
    }
    return info
  } catch {
    return null
  }
}
