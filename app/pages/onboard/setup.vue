<template>
  <div class="min-h-screen flex flex-col relative">

    <!-- Timeline -->
    <div class="w-full pt-12 lg:pt-[90px]">
      <!--
        CSS Grid: 9 columns = 5 line segments (1fr each) + 4 step rects (40px each)
        Row 1 → lines + step rects
        Row 2 → empty cells + labels (labels overflow their 40px cell visually)
      -->
      <div class="setup-timeline">

        <!-- ── Row 1: Lines + step rects ────────────────────────────── -->

        <!-- Segment 0: left edge → step 0 (gap only on right) -->
        <div class="pr-[2px]"><div class="h-[2px] w-full" :class="lineClass(0)" /></div>

        <!-- Step 0 -->
        <div class="flex items-center justify-center">
          <div class="timeline-step" :class="stepClass(0)">
            <span v-if="isCompleted(0)">✓</span>
            <span v-else>1</span>
          </div>
        </div>

        <!-- Segment 1: step 0 → step 1 -->
        <div class="px-[2px]"><div class="h-[2px] w-full" :class="lineClass(1)" /></div>

        <!-- Step 1 -->
        <div class="flex items-center justify-center">
          <div class="timeline-step" :class="stepClass(1)">
            <span v-if="isCompleted(1)">✓</span>
            <span v-else>2</span>
          </div>
        </div>

        <!-- Segment 2: step 1 → step 2 -->
        <div class="px-[2px]"><div class="h-[2px] w-full" :class="lineClass(2)" /></div>

        <!-- Step 2 -->
        <div class="flex items-center justify-center">
          <div class="timeline-step" :class="stepClass(2)">
            <span v-if="isCompleted(2)">✓</span>
            <span v-else>3</span>
          </div>
        </div>

        <!-- Segment 3: step 2 → step 3 -->
        <div class="px-[2px]"><div class="h-[2px] w-full" :class="lineClass(3)" /></div>

        <!-- Step 3 -->
        <div class="flex items-center justify-center">
          <div class="timeline-step" :class="stepClass(3)">
            <span v-if="isCompleted(3)">✓</span>
            <span v-else>4</span>
          </div>
        </div>

        <!-- Segment 4: step 3 → right edge (gap only on left) -->
        <div class="pl-[2px]"><div class="h-[2px] w-full" :class="lineClass(4)" /></div>

        <!-- ── Row 2: Labels (overflow their 40px cell visually) ──── -->

        <div /><!-- empty seg 0 -->

        <div class="flex justify-center">
          <span class="timeline-step-label" :class="{ 'timeline-step-label--active': isActive(0) }">
            {{ t('onboard.setup.steps.folders') }}
          </span>
        </div>

        <div /><!-- empty seg 1 -->

        <div class="flex justify-center">
          <span class="timeline-step-label" :class="{ 'timeline-step-label--active': isActive(1) }">
            {{ t('onboard.setup.steps.screenscraper') }}
          </span>
        </div>

        <div /><!-- empty seg 2 -->

        <div class="flex justify-center">
          <span class="timeline-step-label" :class="{ 'timeline-step-label--active': isActive(2) }">
            {{ t('onboard.setup.steps.retroachievements') }}
          </span>
        </div>

        <div /><!-- empty seg 3 -->

        <div class="flex justify-center">
          <span class="timeline-step-label" :class="{ 'timeline-step-label--active': isActive(3) }">
            {{ t('onboard.setup.steps.scanLibrary') }}
          </span>
        </div>

        <div /><!-- empty seg 4 -->

      </div>
    </div>

    <!-- Step content — fills remaining height, centred vertically -->
    <div class="flex-1 flex items-center justify-center px-6 pt-8 pb-16 lg:pt-0">
      <div class="w-full" style="max-width: 820px;">

        <!-- ── Step 0: Folders ───────────────────────────────────────────── -->
        <template v-if="isActive(0)">
          <h2 class="step-title">{{ t('onboard.setup.folders.title') }}</h2>

          <p class="step-subtitle py-5">
            {{ platform === 'ios' ? t('onboard.setup.folders.subtitleIos') : t('onboard.setup.folders.subtitle') }}
          </p>

          <div class="flex items-center gap-3 mt-3">
            <div class="help-circle !text-[#FCB27F] !border-[#FCB27F]">?</div>
            <a class="help-link" :class="{ 'nav-focused': focusedRow === 0 }" href="#">{{ t('onboard.setup.folders.helpLink') }}</a>
          </div>

          <div class="step-spacer" />

          <!-- ROMS folder -->
          <label class="folder-label">
            {{ t('onboard.setup.folders.romsLabel') }}
            <svg class="label-help-icon" width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="8.5" stroke="#9D9EA2" stroke-width="1.5"/><text x="10" y="14" text-anchor="middle" font-size="10" fill="#9D9EA2" font-family="InterLocal">?</text></svg>
          </label>
          <div class="input-row mt-2">
            <div class="input-field">
              <svg class="folder-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" fill="currentColor"/></svg>
              <input class="input-text" type="text" :value="romsFolder?.name ?? ''" :placeholder="t('onboard.setup.folders.choosePlaceholder')" readonly tabindex="-1" />
            </div>
            <button type="button" class="browse-btn" :class="{ 'nav-focused': focusedRow === 1 }" @click="browseRoms">{{ t('onboard.setup.folders.browse') }}</button>
          </div>

          <!-- Google Drive connect (below ROMS input) -->
          <div class="gdrive-section">
            <div class="gdrive-divider">
              <div class="gdrive-divider-line" />
              <span class="gdrive-divider-label">{{ t('onboard.setup.folders.driveOr') }}</span>
              <div class="gdrive-divider-line" />
            </div>

            <template v-if="!gdrive.isConnected.value">
              <button
                type="button"
                class="btn-gdrive"
                :class="{ 'nav-focused': focusedRow === 2 }"
                :disabled="gdrive.loading.value"
                @click="gdrive.connect()"
              >
                <img src="/google-drive.svg" width="20" height="20" alt="" aria-hidden="true" />
                <span>{{ gdrive.loading.value ? t('onboard.setup.folders.driveConnecting') : t('onboard.setup.folders.driveConnect') }}</span>
              </button>
              <p class="gdrive-desc">{{ t('onboard.setup.folders.driveDesc') }}</p>
              <p v-if="gdrive.error.value" class="gdrive-error">{{ gdrive.error.value }}</p>
            </template>

            <template v-else>
              <div class="gdrive-connected" :class="{ 'nav-focused': focusedRow === 2 }">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#22c55e"/><path d="M7 12.5l3.5 3.5L17 9" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <span class="gdrive-connected-label">{{ t('onboard.setup.folders.driveConnected') }}</span>
                <button type="button" class="gdrive-disconnect" @click="gdrive.disconnect()">{{ t('onboard.setup.folders.driveDisconnect') }}</button>
              </div>

              <!-- Drive folder picker -->
              <div class="gdrive-folder-picker">
                <div v-if="gdrive.folder.value" class="gdrive-folder-selected">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" fill="#EC7C0D"/></svg>
                  <span class="gdrive-folder-name-text">{{ gdrive.folder.value.name }}</span>
                  <button type="button" class="gdrive-change-btn" @click="openDriveFolderPicker">{{ t('onboard.setup.folders.driveChange') }}</button>
                </div>
                <button
                  v-else
                  type="button"
                  class="browse-btn"
                  :disabled="driveFolderLoading"
                  @click="openDriveFolderPicker"
                >
                  {{ driveFolderLoading ? '…' : t('onboard.setup.folders.driveChooseFolder') }}
                </button>

                <!-- Folder list dropdown -->
                <ul v-if="showDriveFolderList && !driveFolderLoading" class="gdrive-folder-list">
                  <li v-if="driveFolderList.length === 0" class="gdrive-folder-list-empty">No folders found in Drive root</li>
                  <li
                    v-for="f in driveFolderList"
                    :key="f.id"
                    class="gdrive-folder-list-item"
                    @click="pickDriveFolder(f)"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" fill="currentColor"/></svg>
                    {{ f.name }}
                  </li>
                </ul>
              </div>
            </template>
          </div>

          <!-- BIOS folder -->
          <label class="folder-label mt-8">
            {{ t('onboard.setup.folders.biosLabel') }}
            <svg class="label-help-icon" width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="8.5" stroke="#9D9EA2" stroke-width="1.5"/><text x="10" y="14" text-anchor="middle" font-size="10" fill="#9D9EA2" font-family="InterLocal">?</text></svg>
          </label>
          <div class="input-row mt-2">
            <div class="input-field">
              <svg class="folder-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" fill="currentColor"/></svg>
              <input class="input-text" type="text" :value="biosFolder?.name ?? ''" :placeholder="t('onboard.setup.folders.choosePlaceholder')" readonly tabindex="-1" />
            </div>
            <button type="button" class="browse-btn" :class="{ 'nav-focused': focusedRow === 3 }" @click="browseBios">{{ t('onboard.setup.folders.browse') }}</button>
          </div>

          <div class="step-spacer" />

          <!-- Action buttons -->
          <div class="step-buttons">
            <button type="button" class="btn-back" :class="{ 'nav-focused': focusedRow === 4 && focusedCol === 0 }" @click="goBack">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M18 12H5.5M11.5 18L5.5 12L11.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
              {{ t('onboard.setup.back') }}
            </button>
            <button type="button" class="btn-continue" :class="{ 'nav-focused': focusedRow === 4 && focusedCol === 1 }" @click="goNext">
              {{ t('onboard.setup.continue') }}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M6 12H18.5M12.5 18L18.5 12L12.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
          </div>
        </template>

        <!-- ── Step 1: Screenscraper ─────────────────────────────────────── -->
        <template v-if="isActive(1)">
          <h2 class="step-title">{{ t('onboard.setup.screenscraper.title') }}</h2>

          <p class="step-subtitle py-5">{{ t('onboard.setup.screenscraper.subtitle') }}</p>

          <div class="flex items-center gap-3 mt-3">
            <div class="help-circle !text-[#FCB27F] !border-[#FCB27F]">?</div>
            <a class="help-link" :class="{ 'nav-focused': focusedRow === 0 }" href="#">{{ t('onboard.setup.screenscraper.helpLink') }}</a>
          </div>

          <div class="step-spacer" />

          <!-- Username -->
          <label v-if="!isLoggedIn" class="folder-label" for="ss-username">{{ t('onboard.setup.screenscraper.usernameLabel') }}</label>
          <div v-if="!isLoggedIn" class="input-row mt-2">
            <div
              class="input-field input-field--editable flex-1"
              :class="{ 'nav-focused': focusedRow === 1 && !editingField }"
              @click="openField('username')"
            >
              <input
                id="ss-username"
                class="input-text"
                type="text"
                v-model="ssUsername"
                :placeholder="t('onboard.setup.screenscraper.usernamePlaceholder')"
                autocomplete="username"
                spellcheck="false"
              />
            </div>
          </div>

          <!-- Password -->
          <label v-if="!isLoggedIn" class="folder-label mt-4" for="ss-password">{{ t('onboard.setup.screenscraper.passwordLabel') }}</label>
          <div v-if="!isLoggedIn" class="input-row mt-2">
            <div
              class="input-field input-field--editable flex-1"
              :class="{ 'nav-focused': focusedRow === 2 && !editingField }"
              @click="openField('password')"
            >
              <input
                id="ss-password"
                class="input-text"
                :type="showPassword ? 'text' : 'password'"
                v-model="ssPassword"
                :placeholder="t('onboard.setup.screenscraper.passwordPlaceholder')"
                autocomplete="current-password"
                spellcheck="false"
              />
              <!-- H hint: visible on keyboard/desktop when this row is focused -->
              <span
                v-if="focusedRow === 2 && !isGamepadInput && !editingField"
                class="password-hint-badge"
                title="Press H to toggle"
              >H</span>
              <!-- Eye toggle icon -->
              <button
                type="button"
                class="eye-btn"
                :title="t('onboard.setup.screenscraper.togglePassword')"
                @click.stop="showPassword = !showPassword"
              >
                <!-- Eye open -->
                <svg v-if="!showPassword" width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                  <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5"/>
                </svg>
                <!-- Eye crossed -->
                <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                  <line x1="1" y1="1" x2="23" y2="23" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
              </button>
            </div>
          </div>

          <!-- Inline error (close to inputs) -->
          <div v-if="ssError && !isLoggedIn" class="ss-error-row" style="margin-top:10px; margin-bottom:6px;">
            <span class="ss-error-circle" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 5v7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </span>
            <div style="font-family: ClashGroteskLocal, FractulLocal, InterLocal; font-size:14px">{{ ssError }}</div>
          </div>

          <div class="step-spacer" />

          <!-- Create account / Login / Logged state -->
          <div class="mt-2">
            <template v-if="!isLoggedIn">
              <div>
                <div class="flex gap-3 items-center justify-end">
                  <a
                    href="https://www.screenscraper.fr/membreinscription.php"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn-sm-outline"
                    :class="{ 'nav-focused': focusedRow === 3 && focusedCol === 0 }"
                  >
                    {{ t('onboard.setup.screenscraper.createAccount') }}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                      <polyline points="15 3 21 3 21 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                      <line x1="10" y1="14" x2="21" y2="3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </a>
                  <button
                    type="button"
                    class="browse-btn"
                    :class="{ 'nav-focused': focusedRow === 3 && focusedCol === 1 }"
                    @click="doLogin"
                  >{{ t('onboard.setup.screenscraper.login') }}</button>
                </div>
              </div>
            </template>

            <template v-else>
              <div class="flex flex-col">
                <!-- removed duplicate ssError here; inline error is shown near inputs when not logged in -->

                <div v-if="isLoggedIn" class="flex items-start justify-between gap-4">
                  <div class="flex flex-col">
                    <div class="ss-success-row mb-2" :class="{ 'nav-focused': focusedRow === 3 && focusedCol === 0 }">
                      <span class="ss-success-circle" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                      </span>
                      <div style="font-family: ClashGroteskLocal, FractulLocal, InterLocal; font-size:14px">{{ t('onboard.setup.screenscraper.loginSuccess') }}</div>
                    </div>
                    <div class="ss-username-box mb-2">{{ profile?.id ?? loggedUsername ?? '' }}</div>
                  </div>
                  <div class="flex items-start">
                    <button type="button" class="logout-btn" :class="{ 'nav-focused': focusedRow === 3 && focusedCol === 1 }" @click="doLogout">
                      {{ t('onboard.setup.screenscraper.logout') }}
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                        <path d="M16 17l5-5-5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                        <path d="M21 12H9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                        <path d="M9 19H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </template>
          </div>

          <div class="step-spacer" />

          <!-- Back / Continue -->
          <div class="step-buttons">
            <button type="button" class="btn-back" :class="{ 'nav-focused': focusedRow === 4 && focusedCol === 0 }" @click="goBack">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M18 12H5.5M11.5 18L5.5 12L11.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
              {{ t('onboard.setup.back') }}
            </button>
            <button type="button" class="btn-continue" :class="{ 'nav-focused': focusedRow === 4 && focusedCol === 1 }" @click="goNext">
              {{ t('onboard.setup.continue') }}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M6 12H18.5M12.5 18L18.5 12L12.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
          </div>
        </template>

        <!-- ── Step 2 — RetroAchievements ──────────────────────────────── -->
        <template v-if="isActive(2)">
          <h2 class="step-title">{{ t('onboard.setup.ra.title') }}</h2>

          <p class="step-subtitle py-5">{{ t('onboard.setup.ra.subtitle') }}</p>

          <div class="flex items-center gap-3 mt-3">
            <div class="help-circle !text-[#FCB27F] !border-[#FCB27F]">?</div>
            <a class="help-link" :class="{ 'nav-focused': focusedRow === 0 }" href="https://retroachievements.org" target="_blank" rel="noopener noreferrer">{{ t('onboard.setup.ra.helpLink') }}</a>
          </div>

          <div class="step-spacer" />

          <!-- Two-column layout -->
          <div class="flex flex-col md:flex-row gap-6">
            <!-- LEFT — User Login -->
            <div class="flex-1 min-w-0">
              <div class="ra-section-header">{{ t('onboard.setup.ra.userLogin') }}</div>

              <template v-if="!isRaLoggedIn">
                <!-- Login -->
                <label class="folder-label" for="ra-username-input">{{ t('onboard.setup.ra.loginLabel') }}</label>
                <div class="input-row mt-2">
                  <div
                    class="input-field input-field--editable flex-1"
                    :class="{ 'nav-focused': focusedRow === 1 && !editingField }"
                    @click="openField('ra-username')"
                  >
                    <input
                      id="ra-username-input"
                      class="input-text"
                      type="text"
                      v-model="raUsername"
                      :placeholder="t('onboard.setup.ra.loginPlaceholder')"
                      autocomplete="username"
                      spellcheck="false"
                    />
                  </div>
                </div>

                <!-- Inline error -->
                <div v-if="raError" class="ss-error-row" style="margin-top:10px; margin-bottom:6px;">
                  <span class="ss-error-circle" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 5v7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                  </span>
                  <div style="font-family: ClashGroteskLocal, FractulLocal, InterLocal; font-size:14px">{{ raError }}</div>
                </div>

                <!-- Create Account + Login buttons -->
                <div class="flex gap-3 items-center mt-4">
                  <a
                    href="https://retroachievements.org/createaccount.php"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn-sm-outline"
                    :class="{ 'nav-focused': focusedRow === 2 && focusedCol === 0 }"
                  >
                    {{ t('onboard.setup.ra.createAccount') }}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                      <polyline points="15 3 21 3 21 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                      <line x1="10" y1="14" x2="21" y2="3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                    </svg>
                  </a>
                  <button
                    type="button"
                    class="browse-btn"
                    :class="{ 'nav-focused': focusedRow === 2 && focusedCol === 1 }"
                    :disabled="raLoginLoading"
                    @click="doRaLogin"
                  >
                    <svg v-if="raLoginLoading" class="btn-spinner" viewBox="0 0 24 24" fill="none" width="14" height="14"><circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2.5" stroke-dasharray="40" stroke-dashoffset="20" stroke-linecap="round"/></svg>
                    {{ t('onboard.setup.ra.login') }}
                  </button>
                </div>
              </template>

              <template v-else>
                <!-- Logged-in state -->
                <div class="flex items-start justify-between gap-4">
                  <div class="flex flex-col">
                    <div class="ss-success-row mb-2" :class="{ 'nav-focused': focusedRow === 2 && focusedCol === 0 }">
                      <span class="ss-success-circle" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                      </span>
                      <div style="font-family: ClashGroteskLocal, FractulLocal, InterLocal; font-size:14px">{{ t('onboard.setup.ra.loginSuccess') }}</div>
                    </div>
                    <div class="ss-username-box mb-2">{{ raLoggedUsername ?? '' }}</div>
                  </div>
                  <div class="flex items-start">
                    <button type="button" class="logout-btn" :class="{ 'nav-focused': focusedRow === 2 && focusedCol === 1 }" @click="doRaLogout">
                      {{ t('onboard.setup.ra.logout') }}
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                        <path d="M16 17l5-5-5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                        <path d="M21 12H9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                        <path d="M9 19H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                      </svg>
                    </button>
                  </div>
                </div>
              </template>
            </div>

            <!-- Vertical divider -->
            <div class="ra-col-divider" />

            <!-- RIGHT — API Connect -->
            <div class="flex-1 min-w-0">
              <div class="ra-section-header">{{ t('onboard.setup.ra.apiConnect') }}</div>

              <template v-if="!isRaApiConnected">
                <!-- API Key -->
                <label class="folder-label" for="ra-apikey-input">
                  {{ t('onboard.setup.ra.apiKeyLabel') }}
                  <svg class="label-help-icon" width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="8.5" stroke="#9D9EA2" stroke-width="1.5"/><text x="10" y="14" text-anchor="middle" font-size="10" fill="#9D9EA2" font-family="InterLocal">?</text></svg>
                </label>
                <div class="input-row mt-2">
                  <div
                    class="input-field input-field--editable flex-1"
                    :class="{ 'nav-focused': focusedRow === 3 && !editingField }"
                    @click="openField('ra-apikey')"
                  >
                    <input
                      id="ra-apikey-input"
                      class="input-text"
                      type="text"
                      v-model="raApiKey"
                      :placeholder="t('onboard.setup.ra.apiKeyPlaceholder')"
                      autocomplete="off"
                      spellcheck="false"
                    />
                  </div>
                </div>

                <!-- Connect button -->
                <div class="flex justify-end mt-4">
                  <button
                    type="button"
                    class="browse-btn"
                    :class="{ 'nav-focused': focusedRow === 4 }"
                    :disabled="raConnectLoading"
                    @click="doRaConnect"
                  >
                    <svg v-if="raConnectLoading" class="btn-spinner" viewBox="0 0 24 24" fill="none" width="14" height="14"><circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2.5" stroke-dasharray="40" stroke-dashoffset="20" stroke-linecap="round"/></svg>
                    {{ t('onboard.setup.ra.connect') }}
                  </button>
                </div>
              </template>

              <template v-else>
                <!-- Connected state -->
                <div class="ss-success-row mb-2" :class="{ 'nav-focused': focusedRow === 3 }">
                  <span class="ss-success-circle" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                  </span>
                  <div style="font-family: ClashGroteskLocal, FractulLocal, InterLocal; font-size:14px">{{ t('onboard.setup.ra.connected') }}</div>
                </div>
                <div class="flex justify-end mt-4">
                  <button
                    type="button"
                    class="logout-btn"
                    :class="{ 'nav-focused': focusedRow === 4 }"
                    @click="doRaDisconnect"
                  >
                    {{ t('onboard.setup.ra.disconnect') }}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                      <path d="M16 17l5-5-5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                      <path d="M21 12H9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                      <path d="M9 19H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </button>
                </div>
              </template>
            </div>
          </div>

          <div class="step-spacer" />

          <!-- Back / Continue -->
          <div class="step-buttons">
            <button type="button" class="btn-back" :class="{ 'nav-focused': focusedRow === 5 && focusedCol === 0 }" @click="goBack">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M18 12H5.5M11.5 18L5.5 12L11.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
              {{ t('onboard.setup.back') }}
            </button>
            <button type="button" class="btn-continue" :class="{ 'nav-focused': focusedRow === 5 && focusedCol === 1 }" @click="goNext">
              {{ t('onboard.setup.continue') }}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M6 12H18.5M12.5 18L18.5 12L12.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
          </div>
        </template>

        <!-- ── Step 3 — Scan Library (final) ──────────────────────────── -->
        <template v-if="isActive(3)">
          <div class="flex flex-col items-center justify-center text-center gap-6 py-8">

            <!-- Joystick image (always visible) -->
            <img
              src="/onboard-joystick.png"
              width="160"
              height="160"
              alt=""
              class="rounded-[22px]"
              draggable="false"
            />

            <!-- ── IDLE: title + subtitle + button ── -->
            <template v-if="scanState === 'idle'">
              <h2 class="step-title mt-2">{{ t('onboard.setup.scanLibrary.title') }}</h2>
              <p class="step-subtitle" style="max-width:560px;">{{ t('onboard.setup.scanLibrary.subtitle') }}</p>
              <button
                type="button"
                class="btn-finish mt-4"
                :class="{ 'nav-focused': focusedRow === 0 }"
                @click="startScan"
              >
                {{ t('onboard.setup.scanLibrary.finish') }}
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                  <path d="M6 12H18.5M12.5 18L18.5 12L12.5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
            </template>

            <!-- ── SCANNING: progress bar ── -->
            <template v-else-if="scanState === 'scanning'">
              <p class="step-subtitle" style="max-width:480px;">{{ t('onboard.setup.scanLibrary.scanning') }}</p>

              <!-- Track -->
              <div style="width:480px; max-width:100%; height:8px; border-radius:4px; background:rgba(255,255,255,0.1); overflow:hidden;">
                <div
                  :style="{
                    width: scanner.progress.value + '%',
                    height: '100%',
                    background: 'var(--accentColorBg)',
                    borderRadius: '4px',
                    transition: 'width 0.4s ease',
                  }"
                />
              </div>

              <!-- Current system message -->
              <p style="font-family: InterLocal, ui-sans-serif, sans-serif; font-size:13px; color:#64676C; max-width:480px; min-height:20px;">
                {{ scanner.message.value }}
              </p>
            </template>

            <!-- ── DONE: summary ── -->
            <template v-else>
              <h2 class="step-title mt-2">{{ scanSummaryTitle }}</h2>
              <p class="step-subtitle" style="max-width:560px;">{{ scanSummarySubtitle }}</p>
            </template>

          </div>
        </template>

      </div>
    </div>

    <!-- ── Virtual Keyboard overlay (gamepad only) ──────────────────────── -->
    <Teleport to="body">
      <div v-if="editingField !== null && isGamepadInput" class="vk-overlay" @click.self="editingField = null">
        <div class="vk-panel">
          <!-- Preview of what's been typed so far -->
          <div class="vk-preview">
            <template v-if="vkIsPassword">
              <span v-if="vkCurrentValue.length === 0" class="vk-preview-placeholder">{{ t(vkPlaceholderKey) }}</span>
              <span v-else>{{ '●'.repeat(vkCurrentValue.length) }}</span>
            </template>
            <template v-else>
              <span v-if="vkCurrentValue.length === 0" class="vk-preview-placeholder">{{ t(vkPlaceholderKey) }}</span>
              <span v-else>{{ vkCurrentValue }}</span>
            </template>
            <span class="vk-cursor" />
          </div>
          <!-- Key rows -->
          <div v-for="(row, ri) in VK_ROWS" :key="ri" class="vk-row">
            <button
              v-for="(key, ci) in row"
              :key="ci"
              type="button"
              class="vk-key"
              :class="{
                'vk-key--focused':   vkRow === ri && vkCol === ci,
                'vk-key--wide':      key === 'SP',
                'vk-key--done':      key === '✓',
                'vk-key--shift-on':  key === '⇧' && vkShift,
              }"
              @click="vkPressKey(key)"
            >{{ vkKeyLabel(key) }}</button>
          </div>
        </div>
      </div>
    </Teleport>

  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { usePlatform } from '~/composables/usePlatform'
import { useRomScanner } from '~/composables/useRomScanner'

const { t } = useI18n()
const { platform, detectPlatform } = usePlatform()
const router = useRouter()
const { activeInput } = useInputManager()
const { setHints, setNavMenu } = useBottomBar()
const { setCustomNav } = useNavigation()

// ── Step state ────────────────────────────────────────────────────────────────
const currentStep = ref(0)
const STEP_COUNT  = 4

function isCompleted(i: number) { return i < currentStep.value }
function isActive(i: number)    { return i === currentStep.value }

function stepClass(i: number): string {
  if (isActive(i))    return 'timeline-step--active'
  if (isCompleted(i)) return 'timeline-step--completed'
  return 'timeline-step--upcoming'
}

function lineClass(seg: number): string {
  return seg <= currentStep.value ? 'timeline-line--active' : 'timeline-line--inactive'
}

// ── Page navigation ───────────────────────────────────────────────────────────
function goNext() {
  if (currentStep.value < STEP_COUNT - 1) {
    focusedRow.value = 0
    focusedCol.value = 1
    currentStep.value++
  } else {
    setOnboardCompleted(true)
    void router.push('/home')
  }
}

function goBack() {
  if (currentStep.value > 0) {
    focusedRow.value = 0
    focusedCol.value = 1
    currentStep.value--
  } else {
    void router.push('/onboard')
  }
}

// ── Google Drive ──────────────────────────────────────────────────────────────
const gdrive = useGoogleDrive()
// ── Screenscraper service
const { isLoggedIn, profile, loggedUsername, loginScreenscraper, logoutScreenscraper } = useScreenscraper()
// ── RetroAchievements service
const { isRaLoggedIn, raLoggedUsername, raStoredApiKey, isRaApiConnected, loginRa, logoutRa, connectRaApiKey, disconnectRaApiKey } = useRetroAchievements()
const raLists = useRaGameLists()

// ── Shared 2D focus state (per step, reset on transition) ────────────────────
const focusedRow = ref(0)
const focusedCol = ref(1)   // used on the Back/Continue row

// Scroll the focused element into view whenever focus moves
watch([focusedRow, focusedCol], () => {
  nextTick(() => {
    document.querySelector<HTMLElement>('.nav-focused')
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  })
})

// ── Step 0 — Folders ─────────────────────────────────────────────────────────
// Rows: 0=help 1=ROMS browse 2=GDrive 3=BIOS browse 4=Back/Continue
const ROW_COUNT_0 = 5

function navConfirmStep0() {
  switch (focusedRow.value) {
    case 0: break   // help link — future modal
    case 1: browseRoms(); break
    case 2: gdrive.isConnected.value ? gdrive.disconnect() : gdrive.connect(); break
    case 3: browseBios(); break
    case 4: focusedCol.value === 0 ? goBack() : goNext(); break
  }
}

// ── Step 1 — Screenscraper ───────────────────────────────────────────────────
// Rows: 0=help 1=username 2=password 3=createAccount 4=login 5=Back/Continue
const ROW_COUNT_1  = 5   // 0=help 1=username 2=password 3=create/login 4=back/continue
const ssUsername   = ref('')
const ssPassword   = ref('')
const showPassword = ref(false)
const ssError      = ref<string | null>(null)

// ── Step 2 — RetroAchievements ────────────────────────────────────────────────
// Rows: 0=help 1=ra-username 2=create/login 3=ra-apikey 4=connect 5=back/continue
const ROW_COUNT_2    = 6
const raUsername     = ref('')
const raApiKey       = ref(raStoredApiKey.value)
const raError        = ref<string | null>(null)

// ── Step 3 — Scan Library ─────────────────────────────────────────────────────
// Rows: 0=finish button
const ROW_COUNT_3 = 1

const scanner = useRomScanner()
type ScanState = 'idle' | 'scanning' | 'done'
const scanState = ref<ScanState>('idle')

const scanSummaryTitle = computed(() => {
  const total = scanner.results.value.reduce((a, r) => a + r.romCount, 0)
  return total === 0
    ? t('onboard.setup.scanLibrary.scanNone')
    : t('onboard.setup.scanLibrary.scanDone', {
        count:   total,
        systems: scanner.results.value.length,
      })
})
const scanSummarySubtitle = computed(() =>
  scanner.results.value
    .map(r => `${r.systemName}: ${r.romCount}`)
    .join(' · '),
)

async function startScan() {
  if (scanState.value !== 'idle') return
  scanState.value = 'scanning'
  await scanner.scan()
  scanState.value = 'done'
  // Auto-navigate to home after showing summary
  setTimeout(() => goNext(), 2000)
}

// ── Virtual keyboard (gamepad only) ──────────────────────────────────────────
type EditingField = 'username' | 'password' | 'ra-username' | 'ra-apikey'
const editingField = ref<EditingField | null>(null)
const vkRow   = ref(0)
const vkCol   = ref(0)
const vkShift = ref(false)

const isGamepadInput = computed(() => {
  const a = activeInput.value
  return a === 'xbox' || a === 'playstation' || a === 'switch' || a === 'gamepad'
})

const VK_ROWS = [
  ['q','w','e','r','t','y','u','i','o','p'],
  ['a','s','d','f','g','h','j','k','l'],
  ['z','x','c','v','b','n','m'],
  ['1','2','3','4','5','6','7','8','9','0'],
  ['@','_','-','.','⇧','SP','⌫','✓'],
] as const

function vkKeyLabel(key: string): string {
  if (key === 'SP') return 'Space'
  if (key === '⇧')  return vkShift.value ? '⇧↑' : '⇧'
  return (vkShift.value && key.length === 1) ? key.toUpperCase() : key
}

function _fieldRef(field: EditingField | null) {
  switch (field) {
    case 'username':    return ssUsername
    case 'password':    return ssPassword
    case 'ra-username': return raUsername
    case 'ra-apikey':   return raApiKey
    default:            return null
  }
}

const vkCurrentValue = computed(() => _fieldRef(editingField.value)?.value ?? '')
const vkIsPassword   = computed(() =>
  (editingField.value === 'password' && !showPassword.value)
)
const vkPlaceholderKey = computed(() => {
  switch (editingField.value) {
    case 'username':    return 'onboard.setup.screenscraper.usernamePlaceholder'
    case 'password':    return 'onboard.setup.screenscraper.passwordPlaceholder'
    case 'ra-username': return 'onboard.setup.ra.loginPlaceholder'
    case 'ra-apikey':   return 'onboard.setup.ra.apiKeyPlaceholder'
    default:            return ''
  }
})

function vkPressKey(key: string) {
  const field = editingField.value
  if (!field) return
  const target = _fieldRef(field)
  if (!target) return
  switch (key) {
    case '⇧':  vkShift.value = !vkShift.value; return
    case '⌫':  target.value  = target.value.slice(0, -1); return
    case '✓':  editingField.value = null; return
    case 'SP': target.value += ' '; break
    default:
      target.value += (vkShift.value ? key.toUpperCase() : key)
      vkShift.value = false
  }
}

function vkRowLen(ri: number) { return VK_ROWS[ri]?.length ?? 1 }

function vkMoveUp() {
  if (vkRow.value > 0) {
    vkRow.value--
    vkCol.value = Math.min(vkCol.value, vkRowLen(vkRow.value) - 1)
  }
}
function vkMoveDown() {
  if (vkRow.value < VK_ROWS.length - 1) {
    vkRow.value++
    vkCol.value = Math.min(vkCol.value, vkRowLen(vkRow.value) - 1)
  }
}
function vkMoveLeft()  { vkCol.value = (vkCol.value - 1 + vkRowLen(vkRow.value)) % vkRowLen(vkRow.value) }
function vkMoveRight() { vkCol.value = (vkCol.value + 1) % vkRowLen(vkRow.value) }
function vkConfirmKey() { vkPressKey(VK_ROWS[vkRow.value]?.[vkCol.value] ?? '') }

function openField(field: EditingField) {
  if (isGamepadInput.value) {
    editingField.value = field
    vkRow.value   = 1
    vkCol.value   = 0
    vkShift.value = false
  } else {
    nextTick(() => {
      const idMap: Record<EditingField, string> = {
        'username':    'ss-username',
        'password':    'ss-password',
        'ra-username': 'ra-username-input',
        'ra-apikey':   'ra-apikey-input',
      }
      ;(document.getElementById(idMap[field]) as HTMLInputElement | null)?.focus()
    })
  }
}

function navConfirmStep1() {
  switch (focusedRow.value) {
    case 0: break
    case 1: openField('username'); break
    case 2: openField('password'); break
    case 3:
      if (!isLoggedIn.value) {
        // not logged in: col 0 = create account (open external), col1 = login
        if (focusedCol.value === 0) window.open('https://www.screenscraper.fr/membreinscription.php', '_blank')
        else doLogin()
      } else {
        // logged in: col0 = status (no-op), col1 = logout
        if (focusedCol.value === 1) doLogout()
      }
      break
    case 4: focusedCol.value === 0 ? goBack() : goNext(); break
  }
}

async function doLogin() {
  ssError.value = null
  const res = await loginScreenscraper(ssUsername.value, ssPassword.value)
  if (!res.success) {
    // Always show the friendly translation instead of raw HTTP errors
    ssError.value = t('onboard.setup.screenscraper.loginError')
    // keep focus on login row
    focusedRow.value = 3
    focusedCol.value = 1
    return
  }
  // success
  ssError.value = null
  editingField.value = null
  focusedRow.value = 3
  focusedCol.value = 1
}

function doLogout() {
  logoutScreenscraper()
  // reset selection to login/create
  focusedRow.value = 3
  focusedCol.value = 0
}

function navConfirmStep2() {
  switch (focusedRow.value) {
    case 0: break                         // help link
    case 1: if (!isRaLoggedIn.value) openField('ra-username'); break
    case 2:
      if (!isRaLoggedIn.value) {
        if (focusedCol.value === 0) window.open('https://retroachievements.org/createaccount.php', '_blank')
        else void doRaLogin()
      } else {
        if (focusedCol.value === 1) doRaLogout()
      }
      break
    case 3: if (!isRaApiConnected.value) openField('ra-apikey'); break
    case 4:
      if (!isRaApiConnected.value) void doRaConnect()
      else doRaDisconnect()
      break
    case 5: focusedCol.value === 0 ? goBack() : goNext(); break
  }
}

async function doRaLogin() {
  raLoginLoading.value = true
  raError.value = null
  try {
    const res = await loginRa(raUsername.value)
    if (!res.success) {
      raError.value = t('onboard.setup.ra.loginError')
      focusedRow.value = 2
      focusedCol.value = 1
      return
    }
    raError.value = null
    editingField.value = null
    focusedRow.value = 2
    focusedCol.value = 1
    void raLists.sync()
  } finally {
    raLoginLoading.value = false
  }
}

async function doRaConnect() {
  raConnectLoading.value = true
  raError.value = null
  try {
    const res = await connectRaApiKey(raApiKey.value)
    if (!res.success) {
      raError.value = t('onboard.setup.ra.connectError')
      focusedRow.value = 4
      return
    }
    editingField.value = null
    focusedRow.value = 4
    void raLists.sync()
  } finally {
    raConnectLoading.value = false
  }
}

function doRaLogout() {
  logoutRa()
  focusedRow.value = 2
  focusedCol.value = 0
}

function doRaDisconnect() {
  disconnectRaApiKey()
  raApiKey.value = ''
  focusedRow.value = 4
}

// H key toggles password visibility (keyboard shortcut, step 1 only)
onMounted(async () => {
  window.addEventListener('keydown', _onH)
  await detectPlatform()
})
onUnmounted(() => { window.removeEventListener('keydown', _onH) })

function _onH(e: KeyboardEvent) {
  if (currentStep.value !== 1) return
  if (e.target instanceof HTMLInputElement) return  // typing in a field — ignore
  if (e.key === 'h' || e.key === 'H') showPassword.value = !showPassword.value
}

// ── Unified custom nav (dispatches per step / VK state) ──────────────────────
const ROW_COUNT = computed(() => {
  if (currentStep.value === 0) return ROW_COUNT_0
  if (currentStep.value === 2) return ROW_COUNT_2
  if (currentStep.value === 3) return ROW_COUNT_3
  return ROW_COUNT_1
})

setNavMenu(false)
setCustomNav({
  up() {
    if (editingField.value) { vkMoveUp(); return }
    focusedRow.value = (focusedRow.value - 1 + ROW_COUNT.value) % ROW_COUNT.value
  },
  down() {
    if (editingField.value) { vkMoveDown(); return }
    focusedRow.value = (focusedRow.value + 1) % ROW_COUNT.value
  },
  left() {
    if (editingField.value) { vkMoveLeft(); return }
    const lastRow = ROW_COUNT.value - 1
    const isMultiCol = focusedRow.value === lastRow ||
      (focusedRow.value === 3 && currentStep.value === 1) ||
      (focusedRow.value === 2 && currentStep.value === 2)
    if (isMultiCol) focusedCol.value = 0
  },
  right() {
    if (editingField.value) { vkMoveRight(); return }
    const lastRow = ROW_COUNT.value - 1
    const isMultiCol = focusedRow.value === lastRow ||
      (focusedRow.value === 3 && currentStep.value === 1) ||
      (focusedRow.value === 2 && currentStep.value === 2)
    if (isMultiCol) focusedCol.value = 1
  },
  confirm() {
    if (editingField.value) { vkConfirmKey(); return }
    if (currentStep.value === 0) navConfirmStep0()
    else if (currentStep.value === 1) navConfirmStep1()
    else if (currentStep.value === 2) navConfirmStep2()
    else if (currentStep.value === 3) {
      if (scanState.value === 'idle') startScan()
      else if (scanState.value === 'done') goNext()
    }
  },
  cancel() {
    if (editingField.value) { editingField.value = null; return }
    goBack()
  },
  extra() {
    // Y / △ / X button (or I on keyboard) — toggle password visibility
    if (currentStep.value === 1 && (focusedRow.value === 2 || editingField.value === 'password')) {
      showPassword.value = !showPassword.value
    }
  },
})

// Update BottomBar hints based on current context
watch([currentStep, focusedRow, editingField, isLoggedIn, isRaLoggedIn], () => {
  const step = currentStep.value
  const row  = focusedRow.value
  if (editingField.value) {
    setHints([
      { action: 'cancel',  label: t('hints.back'),  side: 'left' },
      { action: 'info',    label: t('onboard.setup.screenscraper.togglePassword'), side: 'left' },
      { action: 'confirm', label: t('hints.advance'), side: 'right' },
    ])
    return
  }
  if (step === 0) {
    const isBrowse = row === 1 || row === 3
    setHints([
      { action: 'cancel',  label: t('hints.back'),  side: 'left' },
      ...(isBrowse ? [{ action: 'info' as const, label: t('hints.help'), side: 'left' as const }] : []),
      { action: 'confirm', label: t('hints.next'),  side: 'right' },
    ])
  } else if (step === 1) {
    if (isLoggedIn.value) {
      setHints([
        { action: 'cancel', label: t('hints.back'), side: 'left' },
        { action: 'confirm', label: t('onboard.setup.screenscraper.logout'), side: 'right' },
      ])
      return
    }
    const isPasswordRow = row === 2
    setHints([
      { action: 'cancel',  label: t('hints.back'),  side: 'left' },
      ...(isPasswordRow ? [{ action: 'info' as const, label: t('onboard.setup.screenscraper.togglePassword'), side: 'left' as const }] : []),
      { action: 'confirm', label: t('hints.next'),  side: 'right' },
    ])
  } else if (step === 2) {
    if (isRaLoggedIn.value) {
      setHints([
        { action: 'cancel', label: t('hints.back'), side: 'left' },
        { action: 'confirm', label: t('onboard.setup.ra.logout'), side: 'right' },
      ])
      return
    }
    setHints([
      { action: 'cancel',  label: t('hints.back'),  side: 'left' },
      { action: 'confirm', label: t('hints.next'),  side: 'right' },
    ])
  } else if (step === 3) {
    setHints([
      { action: 'confirm', label: t('onboard.setup.scanLibrary.finish'), side: 'right' },
    ])
  }
}, { immediate: true })

// ── File picker + settings persistence ───────────────────────────────────────
const { romsFolder, biosFolder, setRomsFolder, setBiosFolder, setOnboardCompleted } = useUserSettings()

// ── Google Drive folder picker ────────────────────────────────────────────────
import type { GDriveFolder } from '~/composables/useGoogleDrive'
const driveFolderList    = ref<GDriveFolder[]>([])
const driveFolderLoading = ref(false)
const showDriveFolderList = ref(false)

const raLoginLoading   = ref(false)
const raConnectLoading = ref(false)

async function openDriveFolderPicker() {
  showDriveFolderList.value = true
  driveFolderLoading.value  = true
  try {
    driveFolderList.value = await gdrive.listFolders()
  } catch (e) {
    console.error('[Drive folder picker]', e)
  } finally {
    driveFolderLoading.value = false
  }
}

function pickDriveFolder(folder: GDriveFolder) {
  gdrive.selectFolder(folder)
  showDriveFolderList.value = false
}

async function browseRoms() {
  const picked = await pickFolder()
  if (picked) setRomsFolder(picked)
}

async function browseBios() {
  const picked = await pickFolder()
  if (picked) setBiosFolder(picked)
}
</script>
