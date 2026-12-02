import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Send, Loader2, Mic, MicOff, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAudioRecorder } from "@/hooks/useAudioRecorder";
import { useToast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface ChatInputProps {
  onSendMessage: (message: string) => void;
  isLoading?: boolean;
  disabled?: boolean;
}

export const ChatInput = ({ onSendMessage, isLoading = false, disabled = false }: ChatInputProps) => {
  const [message, setMessage] = useState("");
  const { toast } = useToast();
  const { 
    isRecording, 
    isProcessing, 
    startRecording, 
    stopRecording, 
    transcribeAudio, 
    clearRecording 
  } = useAudioRecorder();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim() && !isLoading && !disabled) {
      onSendMessage(message.trim());
      setMessage("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleAudioTranscription = async (language: string = 'auto') => {
    try {
      const transcriptedText = await transcribeAudio(language);
      if (transcriptedText.trim()) {
        setMessage(prev => prev ? `${prev} ${transcriptedText}` : transcriptedText);
        toast({
          title: "Audio Transcribed",
          description: `Text converted successfully in ${language === 'auto' ? 'auto-detected language' : language}`,
        });
      }
      clearRecording();
    } catch (error) {
      console.error('Transcription error:', error);
      toast({
        title: "Transcription Failed",
        description: error instanceof Error ? error.message : "Could not convert audio to text",
        variant: "destructive",
      });
      clearRecording();
    }
  };

  const handleMicClick = async () => {
    if (isRecording) {
      stopRecording();
      // After stopping, show language selection dropdown
      setTimeout(() => {
        // This will be handled by the dropdown menu
      }, 100);
    } else {
      await startRecording();
    }
  };

  return (
    <div className="border-t border-border/80 bg-background/85 backdrop-blur-md shrink-0">
      <form
        onSubmit={handleSubmit}
        className="max-w-4xl mx-auto flex items-end gap-1.5 sm:gap-2 px-2.5 py-2.5 sm:p-4 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex-1 relative min-w-0 rounded-xl transition-all focus-within:ring-2 focus-within:ring-cobalt/25">
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask FinSight Agent about markets, news catalysts, valuations, or portfolio..."
            className={cn(
              "min-h-[44px] max-h-32 resize-none rounded-xl pr-3 sm:pr-4 bg-muted/50 border-border/80 text-base sm:text-sm transition-colors focus:bg-background",
              "focus-visible:ring-0 focus-visible:border-cobalt/60"
            )}
            disabled={disabled || isLoading}
          />
        </div>
        
        {/* Audio Recording Button */}
        {!isRecording ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="outline"
                disabled={disabled || isLoading || isProcessing}
                className={cn(
                  "h-11 w-11 shrink-0",
                  isProcessing && "opacity-50 cursor-not-allowed"
                )}
              >
                {isProcessing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => startRecording()}>
                <Mic className="h-4 w-4 mr-2" />
                Start Recording
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="destructive"
                className="h-11 w-11 shrink-0 animate-pulse"
              >
                <Square className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => { stopRecording(); setTimeout(() => handleAudioTranscription('auto'), 200); }}>
                <Mic className="h-4 w-4 mr-2" />
                Auto Language
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { stopRecording(); setTimeout(() => handleAudioTranscription('en'), 200); }}>
                <Mic className="h-4 w-4 mr-2" />
                English
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { stopRecording(); setTimeout(() => handleAudioTranscription('hi'), 200); }}>
                <Mic className="h-4 w-4 mr-2" />
                Hindi
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { stopRecording(); clearRecording(); }}>
                <MicOff className="h-4 w-4 mr-2" />
                Cancel
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        
        <motion.div whileTap={{ scale: 0.92 }} className="shrink-0">
          <Button
            type="submit"
            size="icon"
            disabled={!message.trim() || isLoading || disabled}
            className={cn(
              "h-11 w-11 rounded-xl shrink-0 bg-gradient-primary hover:opacity-95 shadow-sm shadow-cobalt/20 transition-all",
              "disabled:opacity-50 disabled:cursor-not-allowed"
            )}
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </motion.div>
      </form>
    </div>
  );
};