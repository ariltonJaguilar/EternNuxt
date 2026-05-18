// Initializes the global input detection system at app boot.
// This ensures listeners are registered before any component mounts,
// so the active input is correct from the first render.
export default defineNuxtPlugin(() => {
  useInputManager()
})
