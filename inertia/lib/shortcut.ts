/** Shortcut label for the platform: "⌘B" on Mac, "Ctrl+B" elsewhere. */
export function shortcutLabel(key: string) {
  const mac = typeof navigator !== 'undefined' && navigator.platform.includes('Mac')
  return mac ? `⌘${key.toUpperCase()}` : `Ctrl+${key.toUpperCase()}`
}
