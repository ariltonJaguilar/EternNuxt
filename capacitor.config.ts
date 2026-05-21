import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.etern.app',
  appName: 'Etern',
  // Points to Nuxt static output (nuxt generate → .output/public)
  webDir: '.output/public',
  server: {
    // Use HTTPS scheme on Android and iOS so window.location.origin is
    // 'https://localhost' — required for secure context APIs and OAuth
    // redirect URIs (https://localhost/auth/google is registered in Google Console).
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    // Patch global fetch() + XHR on Android/iOS to use native HTTP (bypasses CORS).
    // This is required for downloading media from screenscraper.fr on-device.
    CapacitorHttp: {
      enabled: true,
    },
  },
}

export default config
