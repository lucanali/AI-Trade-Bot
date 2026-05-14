/**
 * Routes that render the in-page topbar instead of the marketing Navbar.
 * Used for top spacing on `app-content` and for hiding the marketing Navbar.
 */
export function isDashboardShellPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith("/trade") ||
    pathname.startsWith("/portfolio") ||
    pathname.startsWith("/markets")
  );
}
