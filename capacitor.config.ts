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
    // Placeholder: add Capacitor plugin configs here as needed
  },
}

export default config
