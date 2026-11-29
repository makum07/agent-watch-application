// The history routes take the active data source as `?source=`, read from the cookie the source switcher sets.
export function activeSourceParams(): { source?: string } {
  const source = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('aw-source='))
    ?.split('=')[1];
  return source ? { source } : {};
}
