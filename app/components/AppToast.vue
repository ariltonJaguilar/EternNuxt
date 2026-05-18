<script setup lang="ts">
import { useAppToast } from '~/composables/useAppToast'

const toast = useAppToast()
</script>

<template>
  <Teleport to="body">
    <Transition name="toast">
      <div v-if="toast.visible.value" class="app-toast" role="status" aria-live="polite">
        <!-- Header row -->
        <div class="app-toast-header">
          <!-- Spinner while progress is running -->
          <span v-if="toast.progress.value !== null && toast.progress.value < 100" class="app-toast-spinner" aria-hidden="true" />
          <!-- Check when done -->
          <svg v-else-if="toast.progress.value === 100" class="app-toast-check" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <!-- Default icon -->
          <svg v-else class="app-toast-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.5"/>
            <path d="M12 8v4l2.5 2.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <span class="app-toast-title">{{ toast.title.value }}</span>
          <button class="app-toast-close" aria-label="Dismiss" @click="toast.hide()">
            <svg viewBox="0 0 24 24" fill="none" width="14" height="14" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
            </svg>
          </button>
        </div>

        <!-- Message -->
        <p v-if="toast.message.value" class="app-toast-message">{{ toast.message.value }}</p>

        <!-- Progress bar -->
        <div v-if="toast.progress.value !== null" class="app-toast-bar-track">
          <div class="app-toast-bar-fill" :style="{ width: toast.progress.value + '%' }" />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
