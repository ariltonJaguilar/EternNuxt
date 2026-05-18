/**
 * useAppToast — lightweight singleton toast for in-app notifications.
 *
 * Typical usage:
 *   const toast = useAppToast()
 *   toast.show('Scanning games…', 'Looking for ROMs in your folders')
 *   toast.update('Scanning: SNES', 42)      // update message + progress (0-100)
 *   toast.complete('Done!', '5 games found') // sets progress=100, then auto-dismisses
 *   toast.hide()
 */

const _visible  = ref(false)
const _title    = ref('')
const _message  = ref('')
const _progress = ref<number | null>(null)

let _hideTimer: ReturnType<typeof setTimeout> | null = null

export function useAppToast() {
  function show(title: string, message = '', autoDismissMs = 0) {
    if (_hideTimer) { clearTimeout(_hideTimer); _hideTimer = null }
    _title.value    = title
    _message.value  = message
    _progress.value = null
    _visible.value  = true
    if (autoDismissMs > 0) {
      _hideTimer = setTimeout(hide, autoDismissMs)
    }
  }

  function update(message: string, progress?: number) {
    _message.value = message
    if (progress !== undefined) _progress.value = Math.min(100, Math.max(0, progress))
  }

  /**
   * Mark the current toast as complete: sets progress to 100 (triggers green state),
   * updates the title/message, then auto-dismisses after autoDismissMs.
   */
  function complete(title: string, message = '', autoDismissMs = 2500) {
    if (_hideTimer) { clearTimeout(_hideTimer); _hideTimer = null }
    _title.value    = title
    _message.value  = message
    _progress.value = 100
    _visible.value  = true
    _hideTimer = setTimeout(hide, autoDismissMs)
  }

  function hide() {
    _visible.value  = false
    _progress.value = null
    if (_hideTimer) { clearTimeout(_hideTimer); _hideTimer = null }
  }

  return {
    visible:  readonly(_visible),
    title:    readonly(_title),
    message:  readonly(_message),
    progress: readonly(_progress),
    show,
    update,
    complete,
    hide,
  }
}
