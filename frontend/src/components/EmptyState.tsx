import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import {
  TrendingUp,
  CandlestickChart,
  ShieldAlert,
  Landmark,
  ArrowUpRight,
  Sparkles,
} from "lucide-react";

interface EmptyStateProps {
  onExampleClick: (message: string) => void;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.05,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const },
  },
};

export const EmptyState = ({ onExampleClick }: EmptyStateProps) => {
  const examples = [
    {
      icon: TrendingUp,
      tag: "Valuation",
      title: "Valuation & Financial Modeling",
      description:
        "Break down EV/EBITDA multiples, free cash flow yield, and when analysts prefer EV/EBITDA over P/E.",
    },
    {
      icon: CandlestickChart,
      tag: "News RAG",
      title: "Market News & Catalysts",
      description:
        "What is the latest Zerodha Pulse news on RBI policy or Indian banking stocks today?",
    },
    {
      icon: ShieldAlert,
      tag: "Strategy",
      title: "Trading Setups & Risk Management",
      description:
        "How should a swing trader combine RSI divergence, volume profile, and ATR-based stop losses?",
    },
    {
      icon: Landmark,
      tag: "Live Quote",
      title: "Live Stock Quote & Portfolio Check",
      description:
        "Check the live share price of NVDA and summarize how it fits alongside my current portfolio.",
    },
  ];

  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto bg-grid-subtle">
      {/* Subtle Ambient Gradient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,hsl(var(--cobalt)/0.14),transparent_70%)]"
      />

      <div className="relative min-h-full flex items-center justify-center p-3 sm:p-8">
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="max-w-2xl w-full text-center space-y-5 sm:space-y-7 py-2 sm:py-4"
        >
          {/* Animated Logo & Title */}
          <motion.div variants={itemVariants} className="space-y-3 sm:space-y-4">
            <motion.div
              animate={{ y: [0, -4, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
              className="h-14 w-14 sm:h-16 sm:w-16 mx-auto rounded-2xl bg-gradient-primary flex items-center justify-center shadow-lg shadow-cobalt/20 ring-4 ring-cobalt/10"
            >
              <TrendingUp className="h-7 w-7 sm:h-8 sm:w-8 text-white" />
            </motion.div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-cobalt/25 bg-cobalt/10 px-3 py-1 text-[11px] font-medium text-cobalt">
                <Sparkles className="h-3 w-3" />
                LangGraph Multi-Agent Workspace
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Welcome to FinSight Agent
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground px-1 max-w-xl mx-auto leading-relaxed">
                Your agentic AI financial advisor and portfolio intelligence workspace for analysts, portfolio managers, and traders.
              </p>
            </div>
          </motion.div>

          {/* Animated Example Question Cards */}
          <motion.div
            variants={itemVariants}
            className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-3.5"
          >
            {examples.map((example, index) => {
              const Icon = example.icon;
              return (
                <motion.div
                  key={index}
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ type: "spring", stiffness: 360, damping: 24 }}
                >
                  <Button
                    variant="outline"
                    className="group w-full h-full min-h-[104px] p-3.5 sm:p-4 flex flex-col items-start justify-between space-y-2 bg-card/90 backdrop-blur-sm hover:bg-card hover:border-cobalt/50 hover:shadow-md hover:shadow-cobalt/5 transition-all whitespace-normal text-left rounded-xl"
                    onClick={() => onExampleClick(example.description)}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="h-7 w-7 rounded-lg bg-cobalt/10 text-cobalt flex items-center justify-center shrink-0 group-hover:bg-cobalt group-hover:text-white transition-colors">
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="font-semibold text-xs sm:text-sm text-left truncate">
                          {example.title}
                        </span>
                      </div>
                      <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 -translate-x-1 translate-y-1 group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0 group-hover:text-cobalt transition-all shrink-0" />
                    </div>
                    <p className="text-xs text-muted-foreground text-left leading-relaxed">
                      {example.description}
                    </p>
                  </Button>
                </motion.div>
              );
            })}
          </motion.div>

          {/* Capability Strip */}
          <motion.div
            variants={itemVariants}
            className="flex flex-wrap justify-center gap-2 sm:gap-2.5 text-[11px] text-muted-foreground pt-1"
          >
            {[
              "Agentic Reasoning",
              "Market News RAG",
              "Live yfinance Quotes",
              "HITL Portfolio Control",
            ].map((pill) => (
              <span
                key={pill}
                className="rounded-full border border-border/80 bg-card/80 backdrop-blur-xs px-2.5 py-1 font-medium"
              >
                {pill}
              </span>
            ))}
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
};
