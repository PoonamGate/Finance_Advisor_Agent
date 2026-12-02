import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MessageSquare, Shield, X, Trash2, PanelLeftClose, Briefcase } from "lucide-react";
import { cn } from "@/lib/utils";
import { useConversations, type Conversation } from "@/hooks/useConversations";
import { formatDistanceToNow } from "date-fns";
import { Link, useNavigate } from "react-router-dom";

interface ChatSidebarProps {
  isOpen: boolean;
  isCollapsed?: boolean;
  onClose: () => void;
  onToggleCollapse?: () => void;
  className?: string;
}

export const ChatSidebar = ({
  isOpen,
  isCollapsed = false,
  onClose,
  onToggleCollapse,
  className,
}: ChatSidebarProps) => {
  const { conversations, currentConversation, selectConversation, deleteConversation, startNewConversation } = useConversations();
  const navigate = useNavigate();

  const handleConversationClick = (conversation: Conversation) => {
    selectConversation(conversation);
    onClose();
    navigate('/'); // Navigate back to main chat page to show the conversation
  };

  const handleNewChat = () => {
    startNewConversation();
    onClose();
    navigate('/'); // Navigate back to main chat page
  };

  const handleDeleteConversation = (e: React.MouseEvent, conversationId: string) => {
    e.stopPropagation();
    deleteConversation(conversationId);
  };

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed left-0 top-0 h-[100dvh] lg:h-full w-[85vw] max-w-80 sm:w-80 bg-background border-r z-50 transform transition-all duration-200 ease-in-out overflow-hidden shrink-0",
          "lg:relative lg:transform-none lg:z-auto",
          isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          isCollapsed ? "lg:w-0 lg:border-r-0 lg:pointer-events-none" : "lg:w-80",
          className
        )}
        aria-hidden={isCollapsed ? true : undefined}
      >
        <div className="flex flex-col h-full w-full">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b shrink-0">
            <div className="flex items-center gap-2">
              <img
                src="/favicon.svg"
                alt="FinSight Agent Logo"
                className="h-6 w-6 rounded shadow-sm shrink-0"
              />
              <span className="font-semibold text-sm">FinSight Agent</span>
            </div>
            <div className="flex items-center gap-1">
              {onToggleCollapse && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onToggleCollapse}
                  className="hidden lg:inline-flex h-8 w-8"
                  title="Collapse sidebar"
                  aria-label="Collapse sidebar"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                className="lg:hidden h-8 w-8"
                aria-label="Close sidebar"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Chat History */}
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="p-4 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-medium text-muted-foreground">Recent Chats</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleNewChat}
                className="h-7 px-2 text-xs"
              >
                New Chat
              </Button>
            </div>
            <ScrollArea className="flex-1 min-h-0 px-4">
              <div className="space-y-2 pb-4">
                {conversations.map((conversation) => (
                  <div
                    key={conversation.id}
                    className={cn(
                      "group relative rounded-lg transition-all",
                      currentConversation?.id === conversation.id
                        ? "bg-cobalt/10 border-l-2 border-cobalt shadow-xs"
                        : "hover:bg-accent/60"
                    )}
                  >
                    <Button
                      variant="ghost"
                      className="w-full justify-start h-auto p-3 text-left hover:bg-transparent pr-8"
                      onClick={() => handleConversationClick(conversation)}
                    >
                      <MessageSquare
                        className={cn(
                          "h-4 w-4 mr-3 shrink-0 transition-colors",
                          currentConversation?.id === conversation.id
                            ? "text-cobalt"
                            : "text-muted-foreground"
                        )}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{conversation.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(conversation.updated_at), { addSuffix: true })}
                        </div>
                      </div>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity"
                      onClick={(e) => handleDeleteConversation(e, conversation.id)}
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                ))}
                {conversations.length === 0 && (
                  <div className="text-center text-sm text-muted-foreground py-4">
                    No conversations yet.<br />Start chatting to see your history!
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>

          {/* Footer */}
          <div className="border-t p-4 space-y-1 shrink-0">
            <Link to="/portfolio" onClick={onClose}>
              <Button variant="ghost" className="w-full justify-start gap-3">
                <Briefcase className="h-4 w-4" />
                Portfolio (HITL)
              </Button>
            </Link>
            <Link to="/privacy" onClick={onClose}>
              <Button variant="ghost" className="w-full justify-start gap-3">
                <Shield className="h-4 w-4" />
                Privacy Policy
              </Button>
            </Link>
          </div>
        </div>
      </aside>
    </>
  );
};
