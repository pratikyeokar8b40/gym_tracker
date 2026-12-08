import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'bun:test'
import { APP_RELEASE } from '../src/shared/appVersion'
import { createApp } from '../src/worker/app'
import type { Env } from '../src/worker/auth'

function testEnv(overrides: Partial<Env> = {}): Env {
  return {
    APP_ORIGIN: 'https://gym.example.test',
    ASSETS: {
      fetch: () => Promise.resolve(new Response('not found', { status: 404 })),
    } as unknown as Fetcher,
    ...overrides,
  }
}

describe('Forced mobile APK update gate', () => {
  test('android/app/build.gradle matches shared APP_RELEASE versionCode and versionName', () => {
    const gradle = readFileSync('android/app/build.gradle', 'utf8')
    const codeMatch = /versionCode\s+(\d+)/.exec(gradle)
    const nameMatch = /versionName\s+"([^"]+)"/.exec(gradle)
    expect(Number(codeMatch?.[1])).toBe(APP_RELEASE.versionCode)
    expect(nameMatch?.[1]).toBe(APP_RELEASE.versionName)
  })

  test('GET /api/app-version reports updateRequired for older builds and passes current builds', async () => {
    const app = createApp(async () => null)
    const env = testEnv()

    const outdated = await app.request(
      `/api/app-version?build=${APP_RELEASE.versionCode - 1}`,
      { headers: { Origin: 'https://localhost' } },
      env,
    )
    expect(outdated.status).toBe(200)
    expect(outdated.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://localhost',
    )
    const outdatedBody = (await outdated.json()) as {
      updateRequired: boolean
      minBuild: number
      latestBuild: number
      latestVersion: string
      downloadUrl: string
      forceUpdate: boolean
    }
    expect(outdatedBody.updateRequired).toBe(true)
    expect(outdatedBody.forceUpdate).toBe(true)
    expect(outdatedBody.minBuild).toBe(APP_RELEASE.versionCode)
    expect(outdatedBody.latestVersion).toBe(APP_RELEASE.versionName)
    expect(outdatedBody.downloadUrl).toBe(APP_RELEASE.downloadUrl)

    const current = await app.request(
      `/api/app-version?build=${APP_RELEASE.versionCode}`,
      {},
      env,
    )
    expect(current.status).toBe(200)
    const currentBody = (await current.json()) as { updateRequired: boolean }
    expect(currentBody.updateRequired).toBe(false)
  })

  test('outdated Android APK requests are blocked with HTTP 426 across API endpoints while /api/health & /api/app-version remain open', async () => {
    const app = createApp(async () => ({
      sub: 'user-1',
      email: 'member@example.test',
      name: 'Member',
    }))
    const env = testEnv()
    const oldHeaders = {
      'X-App-Platform': 'android',
      'X-App-Build': String(APP_RELEASE.versionCode - 1),
    }

    const blocked = await app.request(
      '/api/session',
      { headers: oldHeaders },
      env,
    )
    expect(blocked.status).toBe(426)
    const blockedBody = (await blocked.json()) as {
      code: string
      updateRequired: boolean
      minBuild: number
    }
    expect(blockedBody.code).toBe('UPDATE_REQUIRED')
    expect(blockedBody.updateRequired).toBe(true)
    expect(blockedBody.minBuild).toBe(APP_RELEASE.versionCode)

    const health = await app.request('/api/health', { headers: oldHeaders }, env)
    expect(health.status).toBe(200)

    const version = await app.request(
      '/api/app-version',
      { headers: oldHeaders },
      env,
    )
    expect(version.status).toBe(200)

    const currentSession = await app.request(
      '/api/session',
      {
        headers: {
          'X-App-Platform': 'android',
          'X-App-Build': String(APP_RELEASE.versionCode),
        },
      },
      env,
    )
    expect(currentSession.status).toBe(200)

    const webSession = await app.request('/api/session', {}, env)
    expect(webSession.status).toBe(200)
  })

  test('MIN_ANDROID_BUILD and APK_DOWNLOAD_URL env overrides are honored', async () => {
    const app = createApp(async () => null)
    const env = testEnv({
      MIN_ANDROID_BUILD: String(APP_RELEASE.versionCode + 1),
      APK_DOWNLOAD_URL: 'https://downloads.example.test/ironhouse.apk',
    })

    const res = await app.request(
      `/api/app-version?build=${APP_RELEASE.versionCode}`,
      {},
      env,
    )
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      updateRequired: boolean
      minBuild: number
      downloadUrl: string
    }
    expect(body.updateRequired).toBe(true)
    expect(body.minBuild).toBe(APP_RELEASE.versionCode + 1)
    expect(body.downloadUrl).toBe('https://downloads.example.test/ironhouse.apk')
  })
})
