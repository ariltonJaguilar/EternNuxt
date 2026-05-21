// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  // SPA mode — no SSR, works with Capacitor file:// and Tauri custom protocol
  ssr: false,

  // Disable pinch-to-zoom on mobile (Capacitor Android/iOS)
  app: {
    head: {
      meta: [
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover',
        },
      ],
    },
  },

  // Required to allow ssr:false + nuxt dev to work correctly with Nuxt 4.4.x
  // (vite-builder resolveServerEntry needs the Environment API config populated)
  experimental: {
    viteEnvironmentApi: true,
  },

  // Modules
  modules: ['@nuxtjs/tailwindcss', '@nuxtjs/i18n'],

  // i18n — single locale for now, ready to expand
  i18n: {
    strategy: 'no_prefix',
    locales: [
      { code: 'en', language: 'en-US', file: 'en.json' },
    ],
    defaultLocale: 'en',
    langDir: 'locales/',
  },

  // Global CSS
  css: ['~/assets/css/main.css'],

  // Tailwind module config
  tailwindcss: {
    cssPath: '~/assets/css/main.css',
    configPath: 'tailwind.config',
    exposeConfig: false,
  },

  // TypeScript strict mode
  typescript: {
    strict: true,
  },

  // Ensure static output dir is predictable for Capacitor / Tauri
  nitro: {
    output: {
      publicDir: '.output/public',
    },
  },

  // Dev-only: proxy neoclone.screenscraper.fr through Vite to avoid CORS
  // blocking fetch() calls when testing media downloads in the browser.
  // On device (Capacitor / Tauri) the native HTTP stack is used instead.
  vite: {
    server: {
      proxy: {
        '/ss-media': {
          target: 'https://neoclone.screenscraper.fr',
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/ss-media/, ''),
        },
      },
    },
  },
})
