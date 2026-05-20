import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.etern.app',
  appName: 'Etern',
  // Points to Nuxt static output (nuxt generate → .output/public)
  webDir: '.output/public',
  server: {
    // Use HTTPS scheme on Android for secure context APIs
    androidScheme: 'https',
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
