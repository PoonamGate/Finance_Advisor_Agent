import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { AnimatedBrandLogo } from "@/components/AnimatedBrandLogo";
import {
  TrendingUp,
  CandlestickChart,
  ShieldAlert,
  Landmark,
  ArrowUpRight,
  Sparkles,
  FileText,
  BrainCircuit,
  Database,
  ShieldCheck,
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
      title: "Valuation & Financial Modeling",
      description:
        "Break down EV/EBITDA multiples, free cash flow yield, and when analysts prefer EV/EBITDA over P/E.",
    },
    {
      icon: CandlestickChart,
      title: "Market News & Catalysts",
      description:
        "What is the latest Zerodha Pulse news on RBI policy or Indian banking stocks today?",
    },
    {
      icon: ShieldAlert,
      title: "Trading Setups & Risk Management",
      description:
        "How should a swing trader combine RSI divergence, volume profile, and ATR-based stop losses?",
    },
    {
      icon: Landmark,
      title: "Live Stock Quote & Portfolio Check",
      description:
        "Check the live share price of NVDA and summarize how it fits alongside my current portfolio.",
    },
  ];

  const architecturePillars = [
    {
      icon: BrainCircuit,
      label: "LangGraph Agents",
      detail: "Tool-calling advisor & HITL portfolio workflows",
    },
    {
      icon: Database,
      label: "Hybrid RAG",
      detail: "Qdrant Cloud Inference + BM25 over 5-day Pulse news",
    },
    {
      icon: TrendingUp,
      label: "Live Market Feeds",
      detail: "Real-time yfinance quotes & USD/INR FX rates",
    },
    {
      icon: ShieldCheck,
      label: "HITL Execution",
      detail: "Approve, reject, or override trade sizes before ledger save",
    },
  ];

  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto bg-grid-subtle">
      {/* Subtle Ambient Gradient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,hsl(var(--cobalt)/0.14),transparent_70%)]"
      />

      <div className="relative min-h-full flex items-center justify-center p-3 sm:p-6 lg:p-8">
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="max-w-3xl w-full text-center space-y-5 sm:space-y-6 py-2 sm:py-4"
        >
          {/* Animated Logo & Title */}
          <motion.div variants={itemVariants} className="space-y-3">
            <motion.div
              animate={{ y: [0, -4, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
              className="h-14 w-14 sm:h-16 sm:w-16 mx-auto rounded-2xl p-1 bg-card border border-cobalt/30 shadow-lg shadow-cobalt/15 ring-4 ring-cobalt/10 flex items-center justify-center"
            >
              <AnimatedBrandLogo className="h-full w-full rounded-xl" />
            </motion.div>

            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-cobalt/25 bg-cobalt/10 px-3 py-1 text-[11px] font-medium text-cobalt">
                <Sparkles className="h-3 w-3" />
                LangGraph Multi-Agent Workspace
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Welcome to FinSight Agent
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground px-1 max-w-2xl mx-auto leading-relaxed">
                Your Agentic AI financial advisor and Human-in-the-Loop portfolio management platform built for equity analysts, portfolio managers, and traders.
              </p>
            </div>
          </motion.div>

          {/* Center Project Overview Card */}
          <motion.div
            variants={itemVariants}
            className="rounded-2xl border border-border/80 bg-card/85 backdrop-blur-md p-4 sm:p-5 text-left shadow-sm space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-cobalt">
                  Project Overview
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-relaxed">
                  FinSight Agent coordinates autonomous LLM reasoning with specialized financial tools—combining{" "}
                  <span className="text-foreground font-medium">Hybrid RAG</span> (Qdrant Cloud + BM25),{" "}
                  <span className="text-foreground font-medium">live Yahoo Finance quotes</span>, and{" "}
                  <span className="text-foreground font-medium">HITL trade execution</span> inside one stateful system.
                </p>
              </div>
              <a
                href="/FinSight_Agent_Whitepaper.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-cobalt/30 bg-cobalt/10 hover:bg-cobalt/15 px-3 py-1.5 text-xs font-semibold text-cobalt transition-colors shrink-0"
              >
                <FileText className="h-3.5 w-3.5" />
                Read Whitepaper
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
              {architecturePillars.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div
                    key={pillar.label}
                    className="rounded-xl border border-border/60 bg-background/70 p-2.5 space-y-1"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Icon className="h-3.5 w-3.5 text-cobalt shrink-0" />
                      <span>{pillar.label}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-snug">
                      {pillar.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </motion.div>

          {/* Animated Example Question Cards */}
          <motion.div variants={itemVariants} className="space-y-2.5">
            <div className="text-xs font-medium text-muted-foreground">
              Try asking FinSight Agent
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
                      className="group w-full h-full min-h-[96px] p-3.5 sm:p-4 flex flex-col items-start justify-between space-y-2 bg-card/90 backdrop-blur-sm hover:bg-card hover:border-cobalt/50 hover:shadow-md hover:shadow-cobalt/5 transition-all whitespace-normal text-left rounded-xl"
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
            </div>
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
};
