import "./globals.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Navbar } from "../components/landing/Navbar";
import { AppContent } from "../components/layout/AppContent";
import { AuthProvider } from "../lib/context/AuthContext";

export const metadata: Metadata = {
  title: "TradeBot AI — Let Claude Trade Crypto For You",
  description:
    "TradeBot AI connects to your Binance account, uses Claude to analyse live crypto markets, and sends Slack trade recommendations for your approval."
};

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <div className="app-shell">
            <Navbar />
            <AppContent>{children}</AppContent>
          </div>
        </AuthProvider>
      </body>
    </html>
  );
}
