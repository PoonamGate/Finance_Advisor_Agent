import { Button } from "@/components/ui/button";
import { TrendingUp, CandlestickChart, ShieldAlert, Landmark } from "lucide-react";

interface EmptyStateProps {
  onExampleClick: (message: string) => void;
}

export const EmptyState = ({ onExampleClick }: EmptyStateProps) => {
  const examples = [
    {
      icon: TrendingUp,
      title: "Equity & Valuation Analysis",
      description: "Break down EV/EBITDA multiples, free cash flow trends, and margin risks in Q3 tech earnings.",
    },
    {
      icon: CandlestickChart,
      title: "Trading Setups & Technicals",
      description: "How should a swing trader combine RSI divergence, volume profile, and ATR-based stop losses?",
    },
    {
      icon: ShieldAlert,
      title: "Portfolio Risk & Hedging",
      description: "What hedging strategies using index options or Treasury duration protect an equity book against rate shocks?",
    },
    {
      icon: Landmark,
      title: "Macro & Central Bank Outlook",
      description: "How do yield curve shifts and central bank rate expectations impact financials, REITs, and growth stocks?",
    },
  ];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-4 sm:p-8">
        <div className="max-w-2xl w-full text-center space-y-8 py-4">
        {/* Logo and Title */}
        <div className="space-y-4">
          <div className="h-16 w-16 mx-auto rounded-full bg-gradient-primary flex items-center justify-center shadow-md">
            <TrendingUp className="h-8 w-8 text-white" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-foreground mb-2">
              Welcome to FinSight Agent
            </h1>
            <p className="text-lg text-muted-foreground">
              Your agentic AI financial advisor and portfolio intelligence workspace built for analysts and traders.
            </p>
          </div>
        </div>

        {/* Example Questions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {examples.map((example, index) => {
            const Icon = example.icon;
            return (
              <Button
                key={index}
                variant="outline"
                className="h-auto p-4 flex flex-col items-start space-y-2 hover:bg-accent transition-colors whitespace-normal text-left"
                onClick={() => onExampleClick(example.description)}
              >
                <div className="flex items-center gap-2 w-full">
                  <Icon className="h-5 w-5 text-cobalt shrink-0" />
                  <span className="font-medium text-sm text-left">{example.title}</span>
                </div>
                <p className="text-xs text-muted-foreground text-left">
                  {example.description}
                </p>
              </Button>
            );
          })}
        </div>

        {/* Features */}
        <div className="text-sm text-muted-foreground space-y-2">
          <p className="font-medium">✨ Powered by LangGraph agentic workflows, live market data &amp; news RAG</p>
          <div className="flex flex-wrap justify-center gap-4 text-xs">
            <span>📊 Equity Research</span>
            <span>📈 Trading Signals</span>
            <span>🛡️ Risk &amp; Hedging</span>
            <span>🏦 Macro &amp; Rates</span>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
