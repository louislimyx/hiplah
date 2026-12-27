/**
 * Resolves a user-supplied `next` path to a same-origin URL, falling back to
 * `/dashboard`. Blocks protocol-relative, backslash, absolute, and CR/LF inputs.
 */
export function resolveSafeNextUrl(
  requestedPath: string | null,
  redirectOrigin: string,
): URL {
  const fallback = new URL("/dashboard", redirectOrigin);
  if (!requestedPath) return fallback;
  if (
    !requestedPath.startsWith("/") ||
    requestedPath.startsWith("//") ||
    requestedPath.includes("\\") ||
    /[\r\n]/.test(requestedPath)
  ) {
    return fallback;
  }
  try {
    const target = new URL(requestedPath, redirectOrigin);
    if (target.origin !== redirectOrigin) {
      return fallback;
    }
    return target;
  } catch {
    return fallback;
  }
}
