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
    <header className={cn(
      "flex items-center justify-between gap-2 p-4 border-b bg-gradient-subtle shrink-0",
      className
    )}>
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          className="lg:hidden"
          aria-label="Open sidebar"
        >
          <Menu className="h-5 w-5" />
        </Button>

        {onToggleSidebarCollapse && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleSidebarCollapse}
            className="hidden lg:inline-flex"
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

        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-gradient-primary flex items-center justify-center shadow-sm">
            <span className="text-white font-bold text-sm">F</span>
          </div>
          <div className="hidden sm:block">
            <h1 className="text-lg font-semibold text-foreground leading-tight">FinSight RAG</h1>
            <p className="text-xs text-muted-foreground">Financial Intelligence for Analysts &amp; Traders</p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex items-center rounded-lg border bg-background/70 p-0.5">
          <Link to="/">
            <Button
              variant={!isPortfolio ? "secondary" : "ghost"}
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-xs"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Research Chat</span>
            </Button>
          </Link>
          <Link to="/portfolio">
            <Button
              variant={isPortfolio ? "secondary" : "ghost"}
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-xs"
            >
              <Briefcase className="h-3.5 w-3.5" />
              <span>Portfolio</span>
            </Button>
          </Link>
        </div>

        {onNewChat && !isPortfolio && (
          <Button
            variant="outline"
            size="sm"
            onClick={onNewChat}
            className="gap-2 hover:bg-accent"
          >
            <PlusCircle className="h-4 w-4" />
            <span className="hidden sm:inline">New Chat</span>
          </Button>
        )}
      </div>
    </header>
  );
};
