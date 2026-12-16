/** Persists the active data source; server components and route handlers read it back as `aw-source`. */
export function writeActiveSourceCookie(id: string) {
  document.cookie = `aw-source=${id}; path=/; max-age=31536000`;
}
