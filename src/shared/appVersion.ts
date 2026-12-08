export type AppVersionInfo = {
  platform: 'android'
  minBuild: number
  latestBuild: number
  latestVersion: string
  downloadUrl: string
  forceUpdate: boolean
  updateRequired: boolean
}

/**
 * Canonical Android APK release metadata. Keep `versionCode` and `versionName`
 * aligned with `android/app/build.gradle` so deploying the Worker automatically
 * requires outdated APKs to update before continuing.
 */
export const APP_RELEASE = {
  versionCode: 5,
  versionName: '1.4',
  downloadUrl:
    'https://github.com/pratikyeokar8b40/gym_tracker/actions/workflows/build-android-apk.yml',
} as const
