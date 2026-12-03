import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  PlusCircle,
  Menu,
  PanelLeftOpen,
  PanelLeftClose,
  MessageSquare,
  Briefcase,
  Sun,
  Moon,
  FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Link, useLocation } from "react-router-dom";

interface ChatHeaderProps {
  onNewChat?: () => void;
  onToggleSidebar?: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebarCollapse?: () => void;
  className?: string;
}

export const ChatHeader = ({
  onNewChat,
  onToggleSidebar,
  isSidebarCollapsed = false,
  onToggleSidebarCollapse,
  className,
}: ChatHeaderProps) => {
  const location = useLocation();
  const isPortfolio = location.pathname === "/portfolio";
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <header
      className={cn(
        "flex items-center justify-between gap-2 px-2.5 py-2.5 sm:px-4 sm:py-3 border-b border-border/80 bg-background/85 backdrop-blur-md shrink-0 min-w-0 z-20",
        className
      )}
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          className="lg:hidden h-9 w-9 shrink-0"
          aria-label="Open sidebar"
        >
          <Menu className="h-5 w-5" />
        </Button>

        {onToggleSidebarCollapse && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleSidebarCollapse}
            className="hidden lg:inline-flex shrink-0"
            title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isSidebarCollapsed ? (
              <PanelLeftOpen className="h-5 w-5" />
            ) : (
              <PanelLeftClose className="h-5 w-5" />
            )}
          </Button>
        )}

        <Link to="/" className="flex items-center gap-2.5 min-w-0 group">
          <motion.img
            whileHover={{ scale: 1.07, rotate: -2 }}
            whileTap={{ scale: 0.95 }}
            transition={{ type: "spring", stiffness: 400, damping: 22 }}
            src="/favicon.svg"
            alt="FinSight Agent Logo"
            className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg shadow-sm shrink-0 ring-1 ring-border/60"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-foreground leading-tight truncate">
                FinSight Agent
              </h1>
              <span className="hidden xl:inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live
              </span>
            </div>
            <p className="hidden sm:block text-[11px] text-muted-foreground truncate">
              Agentic Financial Advisor &amp; Portfolio AI
            </p>
          </div>
        </Link>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Animated Shared-Layout Navigation Switcher */}
        <nav
          aria-label="Primary sections"
          className="flex items-center rounded-xl border border-border/80 bg-muted/50 p-0.5 backdrop-blur-sm"
        >
          <Link to="/" className="relative">
            {!isPortfolio && (
              <motion.span
                layoutId="header-active-tab"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-background shadow-sm border border-border/60"
              />
            )}
            <span
              className={cn(
                "relative z-10 inline-flex items-center gap-1.5 h-7 px-2 sm:px-3 text-xs font-medium rounded-lg transition-colors",
                !isPortfolio ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden md:inline">Research Chat</span>
              <span className="md:hidden">Chat</span>
            </span>
          </Link>

          <Link to="/portfolio" className="relative">
            {isPortfolio && (
              <motion.span
                layoutId="header-active-tab"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-background shadow-sm border border-border/60"
              />
            )}
            <span
              className={cn(
                "relative z-10 inline-flex items-center gap-1.5 h-7 px-2 sm:px-3 text-xs font-medium rounded-lg transition-colors",
                isPortfolio ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Briefcase className="h-3.5 w-3.5 shrink-0" />
              <span>Portfolio</span>
            </span>
          </Link>
        </nav>

        {/* Read Whitepaper Link */}
        <motion.a
          href="/FinSight_Agent_Whitepaper.pdf"
          target="_blank"
          rel="noopener noreferrer"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.96 }}
          title="Read Whitepaper (Architecture PDF)"
          aria-label="Read Whitepaper"
          className="inline-flex items-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-lg border border-border/80 bg-card/70 hover:bg-accent hover:border-cobalt/40 text-xs font-medium text-foreground transition-colors shrink-0"
        >
          <FileText className="h-3.5 w-3.5 text-cobalt shrink-0" />
          <span className="hidden lg:inline">Read Whitepaper</span>
          <span className="hidden sm:inline lg:hidden">Whitepaper</span>
        </motion.a>

        {/* Theme Switcher */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setTheme(isDark ? "light" : "dark")}
          className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground shrink-0"
          title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
          aria-label="Toggle color theme"
        >
          <AnimatePresence mode="wait" initial={false}>
            {isDark ? (
              <motion.span
                key="sun"
                initial={{ rotate: -90, opacity: 0, scale: 0.7 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: 90, opacity: 0, scale: 0.7 }}
                transition={{ duration: 0.16 }}
              >
                <Sun className="h-4 w-4 text-amber-400" />
              </motion.span>
            ) : (
              <motion.span
                key="moon"
                initial={{ rotate: 90, opacity: 0, scale: 0.7 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: -90, opacity: 0, scale: 0.7 }}
                transition={{ duration: 0.16 }}
              >
                <Moon className="h-4 w-4" />
              </motion.span>
            )}
          </AnimatePresence>
        </Button>

        {onNewChat && !isPortfolio && (
          <motion.div whileTap={{ scale: 0.96 }}>
            <Button
              variant="outline"
              size="sm"
              onClick={onNewChat}
              className="h-8 px-2 sm:px-3 gap-1.5 hover:bg-accent shrink-0 shadow-xs"
              title="Start new chat"
              aria-label="Start new chat"
            >
              <PlusCircle className="h-4 w-4 text-cobalt" />
              <span className="hidden sm:inline">New Chat</span>
            </Button>
          </motion.div>
        )}
      </div>
    </header>
  );
};
