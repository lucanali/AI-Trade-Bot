"use client";

import { motion } from "framer-motion";
import { CheckCircle2, Quote, RefreshCw, TrendingDown, TriangleAlert } from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import type { SellApiResponse, TradeRecord } from "./types";
import { formatBalance, formatDurationMs, LOADING_STEPS } from "./types";

type Props = {
  result: TradeRecord | null;
  loading: boolean;
  loadingStep: number;
  sellResult: SellApiResponse | null;
  onTradeAgain: (prompt: string) => void;
};

export function TradeResultCard({ result, loading, loadingStep, sellResult, onTradeAgain }: Props) {
  return (
    <>
      {(result || loading) ? (
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="trade-v2-card pro-result-card">
            <CardContent>
              {loading ? (
                <div className="trade-v2-loading">
                  <RefreshCw size={16} className="spin" />
                  <span>{LOADING_STEPS[loadingStep]}</span>
                </div>
              ) : null}

              {result?.kind === "error" ? (
                <div className="trade-v2-error">
                  <TriangleAlert size={16} />
                  <span>{result.message}</span>
                </div>
              ) : null}

              {result?.kind === "success" ? (
                <>
                  <div className="pro-result-success">
                    <CheckCircle2 size={30} />
                    <h3>Trade Executed Successfully</h3>
                  </div>
                  <div className="trade-v2-result-grid">
                    <div className="result-item"><span>Asset Bought</span><strong>{result.symbol}</strong></div>
                    <div className="result-item"><span>Amount Spent</span><strong>{formatBalance(result.amountSpent)} {result.quoteAsset}</strong></div>
                    <div className="result-item"><span>Average Price</span><strong>{result.price > 0 ? formatBalance(result.price) : "—"} {result.quoteAsset}</strong></div>
                    <div className="result-item"><span>Quantity</span><strong>{result.qty > 0 ? result.qty.toFixed(6) : "—"} {result.asset}</strong></div>
                    <div className="result-item"><span>Order ID</span><strong>{result.orderId}</strong></div>
                    <div className="result-item">
                      <span>Status</span>
                      <Badge variant={["CLOSED", "FILLED"].includes(result.orderStatus) ? "success" : "destructive"}>
                        {result.orderStatus}
                      </Badge>
                    </div>
                  </div>
                  <div className="pro-quote-block">
                    <Quote size={16} />
                    <p>{result.reasoning}</p>
                  </div>
                  <div className="trade-v2-result-actions">
                    <Button onClick={() => onTradeAgain(`invest ${result.amountSpent} ${result.quoteAsset} for maximum profit`)}>
                      Trade Again
                    </Button>
                  </div>
                </>
              ) : null}
            </CardContent>
          </Card>
        </motion.div>
      ) : null}

      {sellResult ? (
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="trade-v2-card pro-result-card">
            <CardContent>
              <div className="pro-result-sell">
                <TrendingDown size={30} />
                <h3>Position Sold</h3>
              </div>
              <div className={`pro-sell-pnl ${sellResult.profitLoss > 0 ? "profit" : sellResult.profitLoss < 0 ? "loss" : "neutral"}`}>
                {sellResult.profitLoss >= 0 ? "+" : ""}
                {sellResult.profitLoss.toFixed(4)} ({sellResult.profitLossPct >= 0 ? "+" : ""}
                {sellResult.profitLossPct.toFixed(2)}%)
              </div>
              <div className="trade-v2-result-grid">
                <div className="result-item"><span>Asset</span><strong>{sellResult.symbol}</strong></div>
                <div className="result-item"><span>Entry Price</span><strong>{sellResult.entryPrice.toFixed(4)}</strong></div>
                <div className="result-item"><span>Exit Price</span><strong>{sellResult.exitPrice.toFixed(4)}</strong></div>
                <div className="result-item"><span>Quantity</span><strong>{sellResult.quantity.toFixed(6)}</strong></div>
                <div className="result-item"><span>Amount Received</span><strong>{sellResult.finalRevenue.toFixed(4)}</strong></div>
                <div className="result-item"><span>Final P&amp;L</span><strong>{sellResult.profitLoss.toFixed(4)}</strong></div>
              </div>
              <p className="trade-v2-muted pro-sell-held">
                Time held: {typeof sellResult.heldForMs === "number" ? formatDurationMs(sellResult.heldForMs) : "—"}
              </p>
            </CardContent>
          </Card>
        </motion.div>
      ) : null}
    </>
  );
}
