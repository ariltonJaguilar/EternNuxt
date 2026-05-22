# Etern — Universal Emulator Frontend

> One codebase that runs as **Web**, **Android APK**, **iOS IPA**, **Windows EXE**, **macOS APP**, and **Linux desktop package**.

| Layer | Tech | Purpose |
|-------|------|---------|
| Frontend | [Nuxt 4](https://nuxt.com) + [Vue 3](https://vuejs.org) | SPA, routing, composables |
| UI | [Tailwind CSS v4](https://tailwindcss.com) | Utility-first, zero-runtime styling |
| Mobile | [Capacitor v7](https://capacitorjs.com) | Android & iOS native wrapper |
| Desktop | [Tauri v2](https://tauri.app) | Windows, macOS & Linux desktop wrapper |
| Language | TypeScript (strict) | Type safety across the stack |

---

## Prerequisites

### All platforms
- **Node.js** ≥ 20 and **npm** ≥ 10
- **Rust** (stable) — required for Tauri
  ```bash
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
  ```

### Android
- **Android Studio** (latest) with Android SDK Platform 34+
- **Java 17+** (bundled with Android Studio)
- `ANDROID_HOME` env variable set

### iOS (macOS only)
- **Xcode 15+** from the Mac App Store
- **CocoaPods**: `sudo gem install cocoapods`
- Apple Developer account (for device builds)

### Desktop (Tauri)
**macOS**: `xcode-select --install`

**Windows**: Visual Studio C++ Build Tools + WebView2

**Linux**:
```bash
sudo apt install libwebkit2gtk-4.1-dev libssl-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev
```

---

## Setup

```bash
npm install
```

---

## Development

### Web (localhost:3000)
```bash
npm run dev
```

### Desktop dev (Tauri hot-reload)
```bash
npm run tauri:dev
```

---

## Building

### Web → `.output/public/`
```bash
npm run build
```

### Android APK
```bash
# First time only — build web assets FIRST, then add the platform
npm run build
npx cap add android

npm run android:build   # builds web + syncs
npm run android:open    # opens Android Studio
```

**Gerando o APK no Android Studio:**

1. Aguarde o **Gradle sync** terminar (barra de progresso no rodapé)
2. Menu **Build → Build Bundle(s) / APK(s) → Build APK(s)**
3. Clique em **"locate"** na notificação que aparece no canto inferior direito
4. O APK estará em:
   ```
   android/app/build/outputs/apk/debug/app-debug.apk
   ```

> Para um APK de **release** assinado:
> **Build → Generate Signed Bundle / APK → APK → create new keystore** (ou use um existente) → preencha as informações → **Release** → **Finish**
> O APK estará em `android/app/build/outputs/apk/release/app-release.apk`

### iOS IPA (macOS only)
```bash
# First time only — build web assets FIRST, then add the platform
npm run build
npx cap add ios

# After making changes to web code, update the native iOS project:
npx cap sync ios      # copies web assets, updates plugins and runs Pod install
# (faster when only web assets changed)
npx cap copy ios      # copy web assets only

# Open the native project in Xcode:
npx cap open ios
# Then build/run from Xcode (simulator or device)
```

### Gerando o IPA (sem Apple Developer Program)

> **Pré-requisito único (primeira vez):** abra o projeto no Xcode, selecione o target **App** → aba **Signing & Capabilities** → marque **Automatically manage signing** → escolha seu **Personal Team**. Isso cria o certificado de desenvolvimento localmente. Só precisa fazer isso uma vez.

```bash
# 1. Build dos assets web
npm run build

# 2. Sincronizar com o projeto iOS
npx cap sync ios

# 3. Gerar o archive (.xcarchive)
xcodebuild \
  -workspace ios/App/App.xcworkspace \
  -scheme App \
  -configuration Release \
  -archivePath ios/build/App.xcarchive \
  archive

# 4. Empacotar o .app como .ipa (sem precisar de conta Apple)
rm -rf ios/build/ipa
mkdir -p ios/build/ipa/Payload
cp -r ios/build/App.xcarchive/Products/Applications/App.app ios/build/ipa/Payload/
cd ios/build/ipa && zip -r App.ipa Payload/
```

O IPA estará em `ios/build/ipa/App.ipa`.

> Para instalar via **AltStore**: envie o `App.ipa` para o amigo → ele abre o AltStore → `+` → seleciona o arquivo → instala. O AltStore re-assina o app automaticamente com o Apple ID dele.

### Desktop (Windows EXE / macOS APP / Linux package)
```bash
npm run tauri:build
```

Output locations:
- **Windows** → `src-tauri/target/release/bundle/msi/`
- **macOS** → `src-tauri/target/release/bundle/dmg/`
- **Linux** → `src-tauri/target/release/bundle/deb/` and `appimage/`

---

## Project Structure

```
Etern/
├── app/
│   ├── pages/index.vue           # Home page (Hello World)
│   ├── components/StatusBadge.vue
│   ├── composables/
│   │   ├── usePlatform.ts        # Runtime platform detection
│   │   ├── useEmulator.ts        # Emulator launcher (placeholder)
│   │   ├── useFilesystem.ts      # ROM filesystem access (placeholder)
│   │   └── useScraper.ts         # Local metadata scraping (placeholder)
│   ├── plugins/capacitor.client.ts
│   └── assets/css/main.css
├── android/                      # Capacitor Android (generated)
├── ios/                          # Capacitor iOS (generated)
├── src-tauri/                    # Tauri desktop wrapper
│   ├── src/{lib,main}.rs
│   ├── capabilities/default.json
│   ├── Cargo.toml
│   └── tauri.conf.json
├── capacitor.config.ts
└── nuxt.config.ts
```

---

## Generate App Icons (Tauri)

Place a `1024×1024` PNG at `src-tauri/icons/app-icon.png` then run:
```bash
npx tauri icon src-tauri/icons/app-icon.png
```

---

## Splash screen background

Place a background image named `background.jpg` at the project `public/` folder so it is served at `/background.jpg`.

Recommended location:

```
public/background.jpg
```

(If you prefer, `app/public/background.jpg` also works when using `app/` as the source directory.)

Also place the centered logo used by the splash screen at:

```
public/etern-logo.png
```

The splash will load `/background.jpg` full-bleed and `/etern-logo.png` centered with a fade animation.

For the onboard first screen background place:

```
public/onboard-background.jpg
```

It will be served at `/onboard-background.jpg` and used by the onboarding route.


---

## Offline-First Notes

- `ssr: false` → pure SPA, no server needed at runtime
- `nuxt generate` → static bundle in `.output/public/`
- Capacitor and Tauri both load the bundle from the **local filesystem**
- Zero network dependencies — add network calls only when explicitly needed

Check out the [Nuxt deployment docs](https://nuxt.com/docs/getting-started/deployment) for more.

