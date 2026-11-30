import { useState, useRef, useEffect } from "react";
import { ChatMessage } from "@/components/ChatMessage";
import { ChatInput } from "@/components/ChatInput";
import { ChatHeader } from "@/components/ChatHeader";
import { ChatSidebar } from "@/components/ChatSidebar";
import { EmptyState } from "@/components/EmptyState";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { useConversations } from "@/hooks/useConversations";
import { API_BASE } from "@/lib/api";
import { loadStoredPortfolio } from "@/lib/portfolioStorage";

type AskResponse = {
  answer: string;
  rag_used?: boolean;
  tools_used?: string[];
  agent_mode?: string;
  live_quotes?: unknown[];
  query_analysis?: Record<string, unknown>;
  performance?: Record<string, unknown>;
  economics?: Record<string, unknown>;
  multilingual_info?: Record<string, unknown>;
  retrieved_documents?: unknown[];
};

const Index = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const {
    messages,
    currentConversation,
    createConversation,
    addMessage,
    startNewConversation,
  } = useConversations();

  // Auto-scroll to bottom when new messages are added
  useEffect(() => {
    if (scrollAreaRef.current) {
      const scrollContainer = scrollAreaRef.current.querySelector(
        "[data-radix-scroll-area-viewport]"
      ) as HTMLDivElement | null;
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight;
      }
    }
  }, [messages]);

  const handleSendMessage = async (content: string) => {
    if (!content.trim()) return;

    setIsLoading(true);

    try {
      // Ensure a conversation exists
      let conversation = currentConversation;
      if (!conversation) {
        const title =
          content.length > 50 ? content.substring(0, 50) + "..." : content;
        conversation = await createConversation(title);
        if (!conversation) {
          throw new Error("Failed to create conversation");
        }
      }

      // Add user message instantly
      await addMessage(conversation.id, content, "user");

      // Call backend agentic orchestrator (passing locally saved portfolio if available)
      const savedPortfolio = loadStoredPortfolio();
      const res = await fetch(`${API_BASE}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: content,
          ...(savedPortfolio ? { portfolio_state: savedPortfolio } : {}),
        }),
      });

      if (!res.ok) {
        // Try to surface server error text
        const text = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${res.statusText} ${text || ""}`);
      }

      const data = (await res.json()) as AskResponse;
      const aiResponse =
        (data?.answer && String(data.answer).trim()) ||
        "Sorry, I couldn't generate an answer.";

      // Add assistant message with agent routing/tool metadata
      await addMessage(conversation.id, aiResponse, "assistant", {
        rag_used: Boolean(data?.rag_used),
        tools_used: Array.isArray(data?.tools_used) ? data.tools_used : [],
        agent_mode: data?.agent_mode,
      });
    } catch (error: any) {
      console.error(error);
      toast({
        title: "Request failed",
        description:
          error?.message ||
          `Failed to reach the backend at ${API_BASE}.`,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleNewChat = () => {
    startNewConversation();
    toast({
      title: "New Chat Started",
      description: "Ready for your financial analysis and market questions!",
    });
  };

  const handleExampleClick = (message: string) => {
    handleSendMessage(message);
  };

  return (
    <div className="h-[100dvh] flex bg-background overflow-hidden">
      {/* Sidebar (responsive mobile drawer + collapsible desktop rail) */}
      <ChatSidebar
        isOpen={sidebarOpen}
        isCollapsed={sidebarCollapsed}
        onClose={() => setSidebarOpen(false)}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <ChatHeader
          onNewChat={handleNewChat}
          onToggleSidebar={() => setSidebarOpen(true)}
          isSidebarCollapsed={sidebarCollapsed}
          onToggleSidebarCollapse={() => setSidebarCollapsed((prev) => !prev)}
        />

        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {messages.length === 0 ? (
            <EmptyState onExampleClick={handleExampleClick} />
          ) : (
            <ScrollArea ref={scrollAreaRef} className="flex-1">
              <div className="max-w-4xl mx-auto">
                {messages.map((message) => (
                  <ChatMessage
                    key={message.id}
                    message={{
                      id: message.id,
                      content: message.content,
                      role: message.role,
                      timestamp: new Date(message.created_at),
                      meta: message.meta,
                    }}
                  />
                ))}
                {isLoading && (
                  <div className="flex justify-start p-4">
                    <div className="bg-ai-bubble rounded-2xl px-4 py-3 max-w-[80%]">
                      <div className="flex items-center gap-2 text-ai-bubble-foreground">
                        <div className="flex gap-1">
                          <div className="w-2 h-2 rounded-full animate-pulse bg-current"></div>
                          <div
                            className="w-2 h-2 rounded-full animate-pulse bg-current"
                            style={{ animationDelay: "0.2s" }}
                          ></div>
                          <div
                            className="w-2 h-2 rounded-full animate-pulse bg-current"
                            style={{ animationDelay: "0.4s" }}
                          ></div>
                        </div>
                        <span className="text-sm">Thinking...</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </ScrollArea>
          )}
        </div>

        <ChatInput onSendMessage={handleSendMessage} isLoading={isLoading} />
      </div>
    </div>
  );
};

export default Index;
