"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { LogOut, Menu, X, Zap } from "lucide-react";
import { Button } from "../ui/button";
import { NavigationMenu, NavigationMenuItem, NavigationMenuLink, NavigationMenuList } from "../ui/navigation-menu";
import { useAuth } from "../../lib/context/AuthContext";
import { isDashboardShellPath } from "../../lib/shellPaths";

export function Navbar() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { isAuthenticated, logout } = useAuth();
  if (isDashboardShellPath(pathname)) return null;
  const isHome = pathname === "/";

  const navItems = [
    { label: "Features", href: isHome ? "#features" : "/features" },
    ...(isAuthenticated ? [{ label: "Portfolio", href: "/portfolio" }] : []),
    { label: "Slack preview", href: "/slack-preview" },
    { label: "How It Works", href: isHome ? "#how-it-works" : "/#how-it-works" },
    { label: "FAQ", href: isHome ? "#faq" : "/faq" }
  ];
  const isTradePage = pathname === "/trade";
  const launchHref = isAuthenticated ? "/trade" : "/signup";
  const launchLabel = isAuthenticated ? "Go to Dashboard" : "Get Started";

  return (
    <header className="landing-navbar">
      <div className="landing-container landing-navbar-inner">
        <Link href="/" className="landing-logo">
          <Zap size={16} />
          <span>TradeBot AI</span>
        </Link>

        <NavigationMenu className="landing-nav-desktop">
          <NavigationMenuList>
            {!isHome ? (
              <NavigationMenuItem>
                <NavigationMenuLink asChild>
                  <Link href="/" className="landing-nav-link">
                    Home
                  </Link>
                </NavigationMenuLink>
              </NavigationMenuItem>
            ) : null}
            {navItems.map((item) => (
              <NavigationMenuItem key={item.href}>
                <NavigationMenuLink asChild>
                  <Link href={item.href} className="landing-nav-link">
                    {item.label}
                  </Link>
                </NavigationMenuLink>
              </NavigationMenuItem>
            ))}
          </NavigationMenuList>
        </NavigationMenu>

        <div className="landing-navbar-actions">
          {!isAuthenticated ? (
            <Button variant="outline" asChild className="landing-signin-btn">
              <Link href="/login">Sign in</Link>
            </Button>
          ) : null}
          <Button asChild className={`landing-launch-btn ${isTradePage ? "landing-launch-btn-active" : ""}`}>
            <Link href={launchHref}>{isTradePage ? "Dashboard" : launchLabel}</Link>
          </Button>
          {isAuthenticated ? (
            <button type="button" className="landing-logout-btn" onClick={() => void logout()} aria-label="Log out">
              <LogOut size={15} strokeWidth={2} aria-hidden />
              <span className="landing-logout-label">Log out</span>
            </button>
          ) : null}
          <button
            type="button"
            className="landing-mobile-toggle"
            onClick={() => setOpen((prev) => !prev)}
            aria-label="Toggle navigation"
            aria-expanded={open}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
      {open ? (
        <div className="landing-mobile-menu">
          {!isAuthenticated ? (
            <Link href="/login" className="landing-mobile-link landing-mobile-signin" onClick={() => setOpen(false)}>
              Sign in
            </Link>
          ) : null}
          {!isHome ? (
            <Link href="/" className="landing-mobile-link" onClick={() => setOpen(false)}>
              Home
            </Link>
          ) : null}
          {navItems.map((item) => (
            <Link key={item.href} href={item.href} className="landing-mobile-link" onClick={() => setOpen(false)}>
              {item.label}
            </Link>
          ))}
          {isAuthenticated ? (
            <button
              type="button"
              className="landing-mobile-link landing-mobile-logout"
              onClick={() => {
                setOpen(false);
                void logout();
              }}
            >
              Log out
            </button>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
