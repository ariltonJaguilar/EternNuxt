import { ref } from 'vue'

const _isOpen = ref(false)

export function useProfilePanel() {
  return {
    isOpen: _isOpen,
    open:  () => { _isOpen.value = true },
    close: () => { _isOpen.value = false },
  }
}
