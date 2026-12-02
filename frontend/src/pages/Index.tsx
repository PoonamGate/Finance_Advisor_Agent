import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bot } from "lucide-react";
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
                <AnimatePresence>
                  {isLoading && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2 }}
                      className="flex justify-start gap-2 sm:gap-3 px-2.5 py-2.5 sm:p-4"
                    >
                      <div className="h-7 w-7 sm:h-8 sm:w-8 rounded-full bg-gradient-primary flex items-center justify-center text-white shrink-0 shadow-sm ring-2 ring-cobalt/15">
                        <Bot className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </div>
                      <div className="bg-ai-bubble/90 border border-border/50 rounded-2xl px-4 py-3 max-w-[82%] shadow-sm">
                        <div className="flex items-center gap-3 text-ai-bubble-foreground">
                          <div className="flex items-end gap-1 h-4">
                            {[0, 0.15, 0.3, 0.45].map((delay, i) => (
                              <motion.span
                                key={i}
                                animate={{ height: ["35%", "100%", "35%"] }}
                                transition={{
                                  duration: 0.85,
                                  repeat: Infinity,
                                  delay,
                                  ease: "easeInOut",
                                }}
                                className="w-1 rounded-full bg-cobalt"
                              />
                            ))}
                          </div>
                          <span className="text-xs sm:text-sm font-medium text-muted-foreground">
                            FinSight Agent is reasoning &amp; routing tools...
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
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
