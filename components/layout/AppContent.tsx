"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { isDashboardShellPath } from "../../lib/shellPaths";

type AppContentProps = {
  children: ReactNode;
};

export function AppContent({ children }: AppContentProps) {
  const pathname = usePathname();
  const noNavOffset = isDashboardShellPath(pathname);
  return (
    <div className={noNavOffset ? "app-content app-content--no-nav-offset" : "app-content"}>
      {children}
    </div>
  );
}
