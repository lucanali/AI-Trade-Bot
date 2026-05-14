import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";

export default function AboutPage() {
  return (
    <main className="container main-under-marketing-nav">
      <section className="hero-title">
        <h1>About AlphaPilot AI</h1>
        <p>Production-ready architecture for AI-driven trade execution and portfolio operations.</p>
      </section>

      <div className="website-grid">
        <Card>
          <CardHeader>
            <CardTitle>How it works</CardTitle>
            <CardDescription>Claude analyses liquid markets and returns a recommendation.</CardDescription>
          </CardHeader>
          <CardContent>Binance execution APIs place market orders after validation checks.</CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Risk controls</CardTitle>
            <CardDescription>Built-in safety checks before any order execution.</CardDescription>
          </CardHeader>
          <CardContent>Minimum notional checks, quote balance checks, and market availability checks.</CardContent>
        </Card>
      </div>
    </main>
  );
}
