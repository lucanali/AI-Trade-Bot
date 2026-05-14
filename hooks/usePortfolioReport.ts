"use client";

import { useCallback, useEffect, useState } from "react";
import { apiCall } from "../lib/api";
import { useAuth } from "../lib/context/AuthContext";

export type PortfolioAssetAnalysis = {
  asset: string;
  balance: number;
  usdtValue: number;
  currentPrice: number;
  change24h: number;
  status: "Opportunity" | "Hold" | "Avoid" | "Deploy";
  reasoning: string;
  action: "Buy" | "Hold" | "Avoid" | "Deploy";
};

export type PortfolioBestOpportunity = {
  asset: string;
  action: string;
  suggestedAmount: number;
  quoteAsset: string;
  holdingPeriod: string;
  expectedGain: string;
  confidence: number;
  reasoning: string;
};

export type PortfolioReportData = {
  id?: string;
  userId?: string;
  generatedAt: string;
  assetsAnalysed: PortfolioAssetAnalysis[];
  bestOpportunity?: PortfolioBestOpportunity | null;
  assetsSelected: string[];
  status?: string;
  expiresAt?: string;
};

type ReportResponse = {
  report: PortfolioReportData | null;
  message?: string;
  error?: string;
};

type AnalyseResponse = {
  reportId: string;
  assetAnalyses: PortfolioAssetAnalysis[];
  bestOpportunity: PortfolioBestOpportunity | null;
  assetsSelected: string[];
  error?: string;
};

export function usePortfolioReport() {
  const { logout } = useAuth();
  const [report, setReport] = useState<PortfolioReportData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastGenerated, setLastGenerated] = useState<Date | null>(null);

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiCall("/api/portfolio/report", { method: "GET", logout });
      const data = (await res.json()) as ReportResponse;
      if (!res.ok) {
        throw new Error(data.error ?? "Could not load portfolio report.");
      }
      setReport(data.report);
      setLastGenerated(data.report?.generatedAt ? new Date(data.report.generatedAt) : null);
    } catch (err) {
      setReport(null);
      setLastGenerated(null);
      setError(err instanceof Error ? err.message : "Could not load portfolio report.");
    } finally {
      setIsLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const generateReport = useCallback(async () => {
    setError(null);
    setIsGenerating(true);
    try {
      const res = await apiCall("/api/portfolio/analyse", { method: "POST", logout });
      const data = (await res.json()) as AnalyseResponse;
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to generate portfolio report.");
      }
      const generatedAt = new Date();
      const nextReport: PortfolioReportData = {
        id: data.reportId,
        generatedAt: generatedAt.toISOString(),
        assetsAnalysed: data.assetAnalyses,
        bestOpportunity: data.bestOpportunity ?? undefined,
        assetsSelected: data.assetsSelected,
        status: "active"
      };
      setReport(nextReport);
      setLastGenerated(generatedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate portfolio report.");
    } finally {
      setIsGenerating(false);
    }
  }, [logout]);

  return {
    report,
    isLoading,
    isGenerating,
    error,
    generateReport,
    lastGenerated
  };
}

