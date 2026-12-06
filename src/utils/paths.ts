/**
 * Prefix an internal site path with Astro's configured BASE_URL so links and
 * static download paths work at both root domains and GitHub Pages subpaths.
 */
export function withBase(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalized}` || "/";
}

/**
 * Return safe anchor attributes when a download URL points to an external host.
 */
export function externalLinkProps(url: string): {
  target?: "_blank";
  rel?: "noopener noreferrer";
} {
  if (/^https?:\/\//i.test(url)) {
    return { target: "_blank", rel: "noopener noreferrer" };
  }
  return {};
}
