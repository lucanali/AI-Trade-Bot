"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Spinner } from "../ui/spinner";
import { useAuth } from "../../lib/context/AuthContext";
import { isDashboardShellPath } from "../../lib/shellPaths";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isAuthLoading, user } = useAuth();

  useEffect(() => {
    if (isAuthLoading) return;

    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }

    if (pathname !== "/onboarding" && user && !user.isOnboarded) {
      router.replace("/onboarding");
    }
  }, [isAuthLoading, isAuthenticated, user, pathname, router]);

  if (isAuthLoading || !isAuthenticated || (pathname !== "/onboarding" && user && !user.isOnboarded)) {
    const padUnderMarketingNav = pathname && !isDashboardShellPath(pathname);
    return (
      <div
        className={`min-h-[70vh] flex items-center justify-center${padUnderMarketingNav ? " auth-guard-loading--nav-offset" : ""}`}
      >
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return <>{children}</>;
}
