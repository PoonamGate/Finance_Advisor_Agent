import { Button } from "@/components/ui/button";
import { PlusCircle, Menu, PanelLeftOpen, PanelLeftClose, MessageSquare, Briefcase } from "lucide-react";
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

  return (
    <header
      className={cn(
        "flex items-center justify-between gap-2 px-2.5 py-2.5 sm:p-4 border-b bg-gradient-subtle shrink-0 min-w-0",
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

        <div className="flex items-center gap-2 min-w-0">
          <img
            src="/favicon.svg"
            alt="FinSight Agent Logo"
            className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg shadow-sm shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-sm sm:text-lg font-semibold text-foreground leading-tight truncate">
              FinSight Agent
            </h1>
            <p className="hidden sm:block text-xs text-muted-foreground truncate">
              Agentic Financial Advisor for Analysts &amp; Traders
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="flex items-center rounded-lg border bg-background/70 p-0.5">
          <Link to="/">
            <Button
              variant={!isPortfolio ? "secondary" : "ghost"}
              size="sm"
              className="h-7 gap-1 px-2 sm:px-2.5 text-xs"
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden md:inline">Research Chat</span>
              <span className="md:hidden">Chat</span>
            </Button>
          </Link>
          <Link to="/portfolio">
            <Button
              variant={isPortfolio ? "secondary" : "ghost"}
              size="sm"
              className="h-7 gap-1 px-2 sm:px-2.5 text-xs"
            >
              <Briefcase className="h-3.5 w-3.5 shrink-0" />
              <span>Portfolio</span>
            </Button>
          </Link>
        </div>

        {onNewChat && !isPortfolio && (
          <Button
            variant="outline"
            size="sm"
            onClick={onNewChat}
            className="h-8 px-2 sm:px-3 gap-1.5 hover:bg-accent shrink-0"
            title="Start new chat"
            aria-label="Start new chat"
          >
            <PlusCircle className="h-4 w-4" />
            <span className="hidden sm:inline">New Chat</span>
          </Button>
        )}
      </div>
    </header>
  );
};
