<script setup lang="ts">
export type BadgeStatus = 'ready' | 'pending' | 'error'

const props = defineProps<{
  label: string
  status: BadgeStatus
}>()

const containerClass = computed(() => ({
  'bg-emerald-500/5 border-emerald-500/20 text-emerald-400': props.status === 'ready',
  'bg-amber-500/5  border-amber-500/20  text-amber-400':   props.status === 'pending',
  'bg-red-500/5    border-red-500/20    text-red-400':     props.status === 'error',
}))

const dotClass = computed(() => ({
  'bg-emerald-400':            props.status === 'ready',
  'bg-amber-400 animate-pulse': props.status === 'pending',
  'bg-red-400':                 props.status === 'error',
}))

const statusLabel = computed(() => ({
  ready:   'Ready',
  pending: 'Pending',
  error:   'Error',
}[props.status]))
</script>

<template>
  <div
    :class="[
      'flex flex-col items-center gap-1.5 p-3 rounded-xl border transition-colors select-none',
      containerClass,
    ]"
  >
    <div class="flex items-center gap-1.5">
      <span :class="['w-2 h-2 rounded-full flex-shrink-0', dotClass]" />
      <span class="text-xs font-semibold">{{ label }}</span>
    </div>
    <span class="text-[10px] opacity-60 uppercase tracking-widest">{{ statusLabel }}</span>
  </div>
</template>
