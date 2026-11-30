import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageMeta {
  rag_used?: boolean;
  tools_used?: string[];
  agent_mode?: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  content: string;
  role: 'user' | 'assistant';
  created_at: string;
  meta?: ChatMessageMeta;
}

interface ConversationsContextType {
  conversations: Conversation[];
  currentConversation: Conversation | null;
  messages: ChatMessage[];
  loading: boolean;
  loadConversations: () => Promise<void>;
  createConversation: (title: string) => Promise<Conversation | null>;
  addMessage: (
    conversationId: string,
    content: string,
    role: 'user' | 'assistant',
    meta?: ChatMessageMeta
  ) => Promise<ChatMessage | null>;
  deleteConversation: (conversationId: string) => Promise<void>;
  selectConversation: (conversation: Conversation) => Promise<void>;
  startNewConversation: () => void;
}

const CONVERSATIONS_STORAGE_KEY = 'finsight_agent_conversations';
const MESSAGES_STORAGE_KEY = 'finsight_agent_messages';
const LEGACY_CONVERSATIONS_STORAGE_KEY = 'finsight_rag_conversations';
const LEGACY_MESSAGES_STORAGE_KEY = 'finsight_rag_messages';

const generateId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
};

const readStoredConversations = (): Conversation[] => {
  try {
    const raw =
      localStorage.getItem(CONVERSATIONS_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_CONVERSATIONS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Conversation[]) : [];
  } catch {
    return [];
  }
};

const readStoredMessages = (): ChatMessage[] => {
  try {
    const raw =
      localStorage.getItem(MESSAGES_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_MESSAGES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ChatMessage[]) : [];
  } catch {
    return [];
  }
};

const ConversationsContext = createContext<ConversationsContextType | undefined>(undefined);

export const ConversationsProvider = ({ children }: { children: ReactNode }) => {
  const [conversations, setConversations] = useState<Conversation[]>(() => readStoredConversations());
  const [allMessages, setAllMessages] = useState<ChatMessage[]>(() => readStoredMessages());
  const [currentConversation, setCurrentConversation] = useState<Conversation | null>(null);
  const [loading] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify(conversations));
    } catch {
      // Ignore storage write errors
    }
  }, [conversations]);

  useEffect(() => {
    try {
      localStorage.setItem(MESSAGES_STORAGE_KEY, JSON.stringify(allMessages));
    } catch {
      // Ignore storage write errors
    }
  }, [allMessages]);

  const messages = currentConversation
    ? allMessages.filter((m) => m.conversation_id === currentConversation.id)
    : [];

  const loadConversations = useCallback(async () => {
    setConversations(readStoredConversations());
    setAllMessages(readStoredMessages());
  }, []);

  const createConversation = useCallback(async (title: string): Promise<Conversation | null> => {
    const now = new Date().toISOString();
    const newConversation: Conversation = {
      id: generateId(),
      title,
      created_at: now,
      updated_at: now,
    };

    setConversations((prev) => [newConversation, ...prev]);
    setCurrentConversation(newConversation);
    return newConversation;
  }, []);

  const addMessage = useCallback(
    async (
      conversationId: string,
      content: string,
      role: 'user' | 'assistant',
      meta?: ChatMessageMeta
    ): Promise<ChatMessage | null> => {
      const now = new Date().toISOString();
      const newMessage: ChatMessage = {
        id: generateId(),
        conversation_id: conversationId,
        content,
        role,
        created_at: now,
        ...(meta ? { meta } : {}),
      };

      setAllMessages((prev) => [...prev, newMessage]);
      setConversations((prev) =>
        prev
          .map((c) => (c.id === conversationId ? { ...c, updated_at: now } : c))
          .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
      );

      return newMessage;
    },
    []
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      setAllMessages((prev) => prev.filter((m) => m.conversation_id !== conversationId));
      setCurrentConversation((prev) => (prev?.id === conversationId ? null : prev));
    },
    []
  );

  const selectConversation = useCallback(async (conversation: Conversation) => {
    setCurrentConversation(conversation);
  }, []);

  const startNewConversation = useCallback(() => {
    setCurrentConversation(null);
  }, []);

  return (
    <ConversationsContext.Provider
      value={{
        conversations,
        currentConversation,
        messages,
        loading,
        loadConversations,
        createConversation,
        addMessage,
        deleteConversation,
        selectConversation,
        startNewConversation,
      }}
    >
      {children}
    </ConversationsContext.Provider>
  );
};

export const useConversations = () => {
  const context = useContext(ConversationsContext);
  if (context === undefined) {
    throw new Error('useConversations must be used within a ConversationsProvider');
  }
  return context;
};
