<script setup lang="ts">
import { useAppToast } from '~/composables/useAppToast'

const toast = useAppToast()
</script>

<template>
  <Teleport to="body">
    <Transition name="toast">
      <div
        v-if="toast.visible.value"
        class="app-toast"
        :class="{ 'app-toast--done': toast.progress.value === 100 }"
        role="status"
        aria-live="polite"
      >

        <!-- Body: icon + text -->
        <div class="app-toast-body">

          <!-- Green checkmark when done -->
          <svg v-if="toast.progress.value === 100" class="app-toast-check" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <!-- Spinner while in progress -->
          <span v-else-if="toast.progress.value !== null" class="app-toast-spinner" aria-hidden="true" />
          <!-- Generic info icon -->
          <svg v-else class="app-toast-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.5"/>
            <path d="M12 8v4l2.5 2.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>

          <!-- Text column -->
          <div class="app-toast-text">
            <div class="app-toast-title-row">
              <span class="app-toast-title">{{ toast.title.value }}</span>
              <button class="app-toast-close" aria-label="Dismiss" @click="toast.hide()">
                <svg viewBox="0 0 24 24" fill="none" width="12" height="12" aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                </svg>
              </button>
            </div>
            <!-- Fixed subtitle during scan; dynamic message for plain notifications and completion -->
            <p v-if="toast.progress.value !== null || toast.message.value" class="app-toast-message">
              {{ (toast.progress.value !== null && toast.progress.value < 100) ? 'This may take a while' : toast.message.value }}
            </p>
          </div>

        </div>

        <!-- Progress bar — flush to bottom and lateral edges via negative margin -->
        <div v-if="toast.progress.value !== null" class="app-toast-bar-track">
          <div class="app-toast-bar-fill" :style="{ width: toast.progress.value + '%' }" />
        </div>

      </div>
    </Transition>
  </Teleport>
</template>
