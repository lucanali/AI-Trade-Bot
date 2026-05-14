"use client";

import { Fragment } from "react";
import { Download, History, Quote } from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import type { UserTrade } from "./types";

type Props = {
  trades: UserTrade[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  loading: boolean;
  error: boolean;
  expandedTradeId: string | null;
  onPageChange: (page: number) => void;
  onToggleExpand: (id: string) => void;
  onRetry: () => void;
};

export function TradeHistory({ trades, totalCount, currentPage, totalPages, loading, error, expandedTradeId, onPageChange, onToggleExpand, onRetry }: Props) {
  return (
    <section className="trade-v2-portfolio">
      <Card className="trade-v2-card pro-card">
        <CardHeader>
          <div className="pro-section-head">
            <div className="pro-head-left">
              <CardTitle className="pro-history-title">TRADE HISTORY</CardTitle>
              <Badge variant="secondary">{totalCount}</Badge>
            </div>
            <Button variant="ghost" size="sm" disabled title="Coming soon">
              <Download size={13} /> Export
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {error ? (
            <div className="trade-v2-error">
              <span>Could not load trade history.</span>
              <Button variant="outline" onClick={onRetry}>Retry</Button>
            </div>
          ) : loading ? (
            <div className="pro-stack">
              {[0, 1, 2].map((idx) => <div key={idx} className="pro-skeleton-line pro-skeleton-tall" />)}
            </div>
          ) : trades.length === 0 ? (
            <div className="pro-empty-state">
              <History size={40} />
              <p className="title">No trades yet</p>
              <p className="trade-v2-muted">Your trade history will appear here once you execute your first trade.</p>
              <Button
                variant="outline"
                onClick={() => document.getElementById("trade-command-section")?.scrollIntoView({ behavior: "smooth", block: "start" })}
              >
                Execute Your First Trade
              </Button>
            </div>
          ) : (
            <>
              <div className="trade-v2-table-wrap">
                <table className="trade-v2-table pro-history-table">
                  <thead>
                    <tr>
                      <th>Date and Time</th>
                      <th>Asset</th>
                      <th>Action</th>
                      <th>Amount Spent</th>
                      <th>Price</th>
                      <th>Quantity</th>
                      <th>Confidence</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {trades.map((trade) => {
                      const confidenceVariant =
                        trade.confidence > 70 ? "success" : trade.confidence >= 50 ? "secondary" : "destructive";
                      return (
                        <Fragment key={trade.id}>
                          <tr>
                            <td>{new Date(trade.executedAt).toLocaleString()}</td>
                            <td>{trade.symbol}</td>
                            <td>
                              <Badge variant={trade.action === "BUY" ? "success" : "destructive"}>{trade.action}</Badge>
                            </td>
                            <td>{trade.amountUsdt.toFixed(2)}</td>
                            <td>{trade.price.toFixed(6)}</td>
                            <td>{trade.quantity.toFixed(6)}</td>
                            <td><Badge variant={confidenceVariant}>{trade.confidence}%</Badge></td>
                            <td>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => onToggleExpand(trade.id)}
                              >
                                Details
                              </Button>
                            </td>
                          </tr>
                          {expandedTradeId === trade.id ? (
                            <tr>
                              <td colSpan={8}>
                                <div className="pro-quote-block">
                                  <Quote size={16} />
                                  <p>{trade.reasoning}</p>
                                </div>
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="pro-pagination">
                <Button variant="outline" onClick={() => onPageChange(Math.max(1, currentPage - 1))} disabled={currentPage <= 1}>Previous</Button>
                <span className="trade-v2-muted">Page {currentPage} of {totalPages}</span>
                <Button variant="outline" onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))} disabled={currentPage >= totalPages}>Next</Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
