import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The same web app, wrapped for Android. `webDir` is the Vite client output
 * from the Cloudflare build (`dist/client`), and the URL scheme is https so
 * storage, service workers and Supabase behave as they do on the web.
 *
 * Google OAuth never runs inside the WebView (Google blocks embedded
 * webviews). `allowNavigation` stays empty so every external URL — including
 * the consent screen — opens in the system browser and returns through
 * com.pratikyeokar.gymtracker://auth/callback.
 */
const config: CapacitorConfig = {
  appId: 'com.pratikyeokar.gymtracker',
  appName: 'Gym Tracker',
  webDir: 'dist/client',
  server: {
    androidScheme: 'https',
    allowNavigation: [],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
  },
}

export default config
