import { Button } from "@/components/ui/button";
import { TrendingUp, CandlestickChart, ShieldAlert, Landmark } from "lucide-react";

interface EmptyStateProps {
  onExampleClick: (message: string) => void;
}

export const EmptyState = ({ onExampleClick }: EmptyStateProps) => {
  const examples = [
    {
      icon: TrendingUp,
      title: "Valuation & Direct Financial Reasoning",
      description: "Break down EV/EBITDA multiples, free cash flow yield, and when analysts prefer EV/EBITDA over P/E.",
    },
    {
      icon: CandlestickChart,
      title: "Live Quotes & Market News (Agent Tools)",
      description: "What is the latest Zerodha Pulse news on RBI policy or Indian banking stocks today?",
    },
    {
      icon: ShieldAlert,
      title: "Trading Setups & Risk Management",
      description: "How should a swing trader combine RSI divergence, volume profile, and ATR-based stop losses?",
    },
    {
      icon: Landmark,
      title: "Live Stock Check & Portfolio Context",
      description: "Check the live share price of NVDA and summarize how it compares to my current portfolio.",
    },
  ];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-3 sm:p-8">
        <div className="max-w-2xl w-full text-center space-y-5 sm:space-y-8 py-2 sm:py-4">
        {/* Logo and Title */}
        <div className="space-y-3 sm:space-y-4">
          <div className="h-12 w-12 sm:h-16 sm:w-16 mx-auto rounded-full bg-gradient-primary flex items-center justify-center shadow-md">
            <TrendingUp className="h-6 w-6 sm:h-8 sm:w-8 text-white" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-1.5 sm:mb-2">
              Welcome to FinSight Agent
            </h1>
            <p className="text-sm sm:text-lg text-muted-foreground px-1">
              Your agentic AI financial advisor that reasons directly and selectively invokes Hybrid RAG news search, live Yahoo Finance quotes, and portfolio tools only when needed.
            </p>
          </div>
        </div>

        {/* Example Questions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
          {examples.map((example, index) => {
            const Icon = example.icon;
            return (
              <Button
                key={index}
                variant="outline"
                className="h-auto p-3.5 sm:p-4 flex flex-col items-start space-y-1.5 sm:space-y-2 hover:bg-accent transition-colors whitespace-normal text-left"
                onClick={() => onExampleClick(example.description)}
              >
                <div className="flex items-center gap-2 w-full">
                  <Icon className="h-4 w-4 sm:h-5 sm:w-5 text-cobalt shrink-0" />
                  <span className="font-medium text-xs sm:text-sm text-left">{example.title}</span>
                </div>
                <p className="text-xs text-muted-foreground text-left leading-relaxed">
                  {example.description}
                </p>
              </Button>
            );
          })}
        </div>

        {/* Features */}
        <div className="text-xs sm:text-sm text-muted-foreground space-y-2">
          <p className="font-medium">✨ LangGraph tool-calling agent · On-demand Hybrid RAG · Live yfinance · HITL Portfolio</p>
          <div className="flex flex-wrap justify-center gap-3 sm:gap-4 text-xs">
            <span>🧠 Direct Financial Reasoning</span>
            <span>📰 On-Demand Pulse RAG Tool</span>
            <span>📈 Live yfinance Quotes</span>
            <span>🛡️ HITL Portfolio Control</span>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
