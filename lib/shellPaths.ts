/**
 * Routes that render the in-page topbar instead of the marketing Navbar.
 * Used to hide the fixed marketing Navbar on dashboard-style shells.
 */
export function isDashboardShellPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith("/trade") ||
    pathname.startsWith("/portfolio") ||
    pathname.startsWith("/markets")
  );
}
