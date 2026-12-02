import { useState } from "react";
import { motion } from "framer-motion";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  User,
  Bot,
  Copy,
  Check,
  Brain,
  Newspaper,
  TrendingUp,
  Briefcase,
} from "lucide-react";

export interface MessageMeta {
  rag_used?: boolean;
  tools_used?: string[];
  agent_mode?: string;
}

export interface Message {
  id: string;
  content: string;
  role: "user" | "assistant";
  timestamp: Date;
  meta?: MessageMeta;
}

interface ChatMessageProps {
  message: Message;
}

const sanitizeSchema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code || []), ["className"]],
    span: [...(defaultSchema.attributes?.span || []), ["className"]],
    div: [...(defaultSchema.attributes?.div || []), ["className"]],
  },
};

/**
 * Normalize LaTeX delimiters (\[...\] and \(...\)) to remark-math compatible $$...$$ and $...$
 * while preserving fenced and inline code blocks.
 * Also escapes standalone currency dollar signs (e.g., $100M, $2,500) so remark-math does not
 * misinterpret two dollar prices in the same paragraph as a math expression.
 */
function preprocessMarkdown(raw: string): string {
  const codeBlockRegex = /(```[\s\S]*?```|`[^`\n]+`)/g;
  const parts = raw.split(codeBlockRegex);

  return parts
    .map((part, idx) => {
      // Odd indices are code blocks / inline code — leave untouched
      if (idx % 2 === 1) return part;

      let text = part;
      // Display math: \[ ... \] -> $$ ... $$
      text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => `\n$$\n${inner.trim()}\n$$\n`);
      // Inline math: \( ... \) -> $ ... $
      text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner) => `$${inner.trim()}$`);

      // Escape currency amounts like $100, $1,250.50, $45B unless followed by math syntax before next $
      text = text.replace(
        /(^|[^\w\\$])\$(\d[\d,]*(?:\.\d+)?(?:\s?(?:[BMKTbmkt]|bn|mn|tr))?)(?![^$\n]*[=^_\\{}])/g,
        (_m, prefix, amount) => `${prefix}\\$${amount}`
      );

      return text;
    })
    .join("");
}

const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="text-lg font-bold text-foreground mt-4 mb-2 first:mt-0 border-b border-border/60 pb-1">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-base font-bold text-foreground mt-4 mb-2 first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-sm font-semibold text-foreground mt-3 mb-1.5 first:mt-0">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="text-sm font-semibold text-foreground/90 mt-2.5 mb-1 first:mt-0">
      {children}
    </h4>
  ),
  p: ({ children }) => (
    <p className="leading-relaxed my-2 first:mt-0 last:mb-0">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-5 my-2 space-y-1">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-5 my-2 space-y-1">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-cobalt bg-background/60 pl-3 pr-2 py-1.5 my-2.5 italic text-muted-foreground rounded-r">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-3 border-border" />,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-cobalt font-medium underline underline-offset-2 hover:text-cobalt-light break-all"
    >
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="my-3 w-full overflow-x-auto rounded-lg border border-border bg-card shadow-sm">
      <table className="w-full border-collapse text-left text-xs sm:text-sm">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-muted/80 text-foreground border-b border-border">
      {children}
    </thead>
  ),
  tbody: ({ children }) => (
    <tbody className="divide-y divide-border/70">{children}</tbody>
  ),
  tr: ({ children }) => (
    <tr className="even:bg-muted/25 hover:bg-muted/40 transition-colors">
      {children}
    </tr>
  ),
  th: ({ children }) => (
    <th className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-3 py-2.5 align-top leading-relaxed min-w-[140px]">
      {children}
    </td>
  ),
  pre: ({ children }) => (
    <pre className="my-3 p-3 rounded-lg bg-slate-950 text-slate-100 overflow-x-auto text-xs font-mono leading-relaxed">
      {children}
    </pre>
  ),
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className && className.includes("language-"));
    if (isBlock) {
      return (
        <code className={cn("font-mono text-xs", className)} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="px-1.5 py-0.5 rounded bg-background/80 border border-border/60 font-mono text-xs text-foreground"
        {...props}
      >
        {children}
      </code>
    );
  },
};

export const ChatMessage = ({ message }: ChatMessageProps) => {
  const isUser = message.role === "user";
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const formattedContent = isUser ? message.content : preprocessMarkdown(message.content);
  const toolsUsed = message.meta?.tools_used || [];

  const renderToolBadge = (tool: string) => {
    if (tool === "search_market_news_rag") {
      return (
        <Badge
          key={tool}
          variant="secondary"
          className="text-[10px] font-medium px-2 py-0.5 gap-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
        >
          <Newspaper className="h-3 w-3" />
          Market News RAG
        </Badge>
      );
    }
    if (tool === "get_live_stock_quote") {
      return (
        <Badge
          key={tool}
          variant="secondary"
          className="text-[10px] font-medium px-2 py-0.5 gap-1 bg-cobalt/10 text-cobalt border border-cobalt/25"
        >
          <TrendingUp className="h-3 w-3" />
          Live Market Quote
        </Badge>
      );
    }
    if (tool === "get_portfolio_summary") {
      return (
        <Badge
          key={tool}
          variant="secondary"
          className="text-[10px] font-medium px-2 py-0.5 gap-1 bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25"
        >
          <Briefcase className="h-3 w-3" />
          Portfolio Summary
        </Badge>
      );
    }
    return (
      <Badge
        key={tool}
        variant="secondary"
        className="text-[10px] font-medium px-2 py-0.5 bg-cobalt/10 text-cobalt border border-cobalt/20"
      >
        {tool}
      </Badge>
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "flex w-full gap-2 sm:gap-3 px-2.5 py-2.5 sm:p-4 min-w-0",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      {!isUser && (
        <Avatar className="h-7 w-7 sm:h-8 sm:w-8 shrink-0 mt-0.5 shadow-sm ring-2 ring-cobalt/15">
          <AvatarFallback className="bg-gradient-primary text-white">
            <Bot className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </AvatarFallback>
        </Avatar>
      )}

      <div
        className={cn(
          "rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 text-sm shadow-sm min-w-0 overflow-hidden transition-shadow",
          isUser
            ? "max-w-[85%] sm:max-w-[80%] bg-user-bubble text-user-bubble-foreground ml-auto shadow-cobalt/10"
            : "max-w-[calc(100%-2.5rem)] sm:max-w-[86%] bg-ai-bubble/90 border border-border/50 text-ai-bubble-foreground mr-auto"
        )}
      >
        {!isUser && message.meta && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {toolsUsed.length === 0 ? (
              <Badge
                variant="secondary"
                className="text-[10px] font-medium px-2 py-0.5 gap-1 bg-background/80 text-muted-foreground border border-border/70"
              >
                <Brain className="h-3 w-3 text-cobalt" />
                Agent Reasoning
              </Badge>
            ) : (
              toolsUsed.map(renderToolBadge)
            )}
          </div>
        )}

        {isUser ? (
          <div className="whitespace-pre-wrap break-words leading-relaxed">
            {message.content}
          </div>
        ) : (
          <div className="break-words overflow-x-auto max-w-full">
            <ReactMarkdown
              remarkPlugins={[remarkGfm, remarkMath]}
              rehypePlugins={[
                rehypeRaw,
                [rehypeSanitize, sanitizeSchema],
                rehypeKatex,
              ]}
              components={markdownComponents}
            >
              {formattedContent}
            </ReactMarkdown>
          </div>
        )}

        <div
          className={cn(
            "flex items-center gap-2 text-xs mt-2 opacity-70",
            isUser ? "justify-end" : "justify-between"
          )}
        >
          <span>
            {message.timestamp.toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          {!isUser && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleCopy}
              className="h-6 w-6 hover:bg-background/50"
              title="Copy response"
              aria-label="Copy response"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-cobalt" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </Button>
          )}
        </div>
      </div>

      {isUser && (
        <Avatar className="h-7 w-7 sm:h-8 sm:w-8 shrink-0 mt-0.5 shadow-sm">
          <AvatarFallback className="bg-navy text-white">
            <User className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </AvatarFallback>
        </Avatar>
      )}
    </motion.div>
  );
};
