/**
 * useAppToast — lightweight singleton toast for in-app notifications.
 *
 * State is stored via Nuxt's useState() so it is shared across all component
 * instances and survives Vite HMR hot-module replacement.
 *
 * Typical usage:
 *   const toast = useAppToast()
 *   toast.show('Scanning games…', 'Looking for ROMs in your folders')
 *   toast.update('Scanning: SNES', 42)      // update message + progress (0-100)
 *   toast.complete('Done!', '5 games found') // sets progress=100, then auto-dismisses
 *   toast.hide()
 */

// Auto-dismiss timer — module-level so it is shared across all instances.
let _hideTimer: ReturnType<typeof setTimeout> | null = null

export function useAppToast() {
  // useState keys ensure all callers share the same reactive state even after
  // Vite HMR reloads a module that imports this composable.
  const visible     = useState<boolean>('app-toast:visible',  () => false)
  const title       = useState<string> ('app-toast:title',    () => '')
  const message     = useState<string> ('app-toast:message',  () => '')
  const progress    = useState<number | null>('app-toast:progress', () => null)
  const isError     = useState<boolean>('app-toast:isError',  () => false)
  const actionLabel = useState<string | null>('app-toast:actionLabel', () => null)
  const actionCb    = useState<(() => void) | null>('app-toast:actionCb', () => null)

  function show(title_: string, message_ = '', autoDismissMs = 0) {
    if (_hideTimer) { clearTimeout(_hideTimer); _hideTimer = null }
    title.value       = title_
    message.value     = message_
    progress.value    = null
    isError.value     = false
    actionLabel.value = null
    actionCb.value    = null
    visible.value     = true
    if (autoDismissMs > 0) {
      _hideTimer = setTimeout(hide, autoDismissMs)
    }
  }

  function update(message_: string, progress_?: number) {
    message.value = message_
    if (progress_ !== undefined) progress.value = Math.min(100, Math.max(0, progress_))
  }

  /**
   * Mark the current toast as complete: sets progress to 100 (triggers green state),
   * updates the title/message, then auto-dismisses after autoDismissMs.
   */
  function complete(title_: string, message_ = '', autoDismissMs = 2500) {
    if (_hideTimer) { clearTimeout(_hideTimer); _hideTimer = null }
    title.value       = title_
    message.value     = message_
    progress.value    = 100
    isError.value     = false
    actionLabel.value = null
    actionCb.value    = null
    visible.value     = true
    _hideTimer = setTimeout(hide, autoDismissMs)
  }

  /**
   * Show the toast in error state: red spinner + full red bar, then auto-dismiss.
   */
  function error(title_: string, message_ = '', autoDismissMs = 4000, action?: { label: string; callback: () => void }) {
    if (_hideTimer) { clearTimeout(_hideTimer); _hideTimer = null }
    title.value       = title_
    message.value     = message_
    progress.value    = 100   // fills the bar so it's visible
    isError.value     = true
    actionLabel.value = action?.label ?? null
    actionCb.value    = action?.callback ?? null
    visible.value     = true
    _hideTimer = setTimeout(hide, autoDismissMs)
  }

  function hide() {
    visible.value     = false
    progress.value    = null
    isError.value     = false
    actionLabel.value = null
    actionCb.value    = null
    if (_hideTimer) { clearTimeout(_hideTimer); _hideTimer = null }
  }

  return {
    visible:     readonly(visible),
    title:       readonly(title),
    message:     readonly(message),
    progress:    readonly(progress),
    isError:     readonly(isError),
    actionLabel: readonly(actionLabel),
    actionCb:    readonly(actionCb),
    show,
    update,
    complete,
    error,
    hide,
  }
}
