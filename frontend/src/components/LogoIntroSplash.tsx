import { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AnimatedBrandLogo } from "./AnimatedBrandLogo";

interface LogoIntroSplashProps {
  visible: boolean;
  onComplete: () => void;
}

export const LogoIntroSplash = ({ visible, onComplete }: LogoIntroSplashProps) => {
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      onComplete();
    }, 1550);
    return () => window.clearTimeout(timer);
  }, [visible, onComplete]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="finsight-intro-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          onClick={onComplete}
          role="dialog"
          aria-label="FinSight Agent loading"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-background/98 backdrop-blur-xl px-6 cursor-pointer select-none"
        >
          {/* Ambient radial glow behind the opening logo */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 0.9, scale: 1.1 }}
            transition={{ duration: 0.9, ease: "easeOut" }}
            className="pointer-events-none absolute h-72 w-72 rounded-full bg-[radial-gradient(circle,hsl(var(--cobalt)/0.28),transparent_70%)] blur-2xl"
          />

          <div className="relative flex flex-col items-center text-center gap-4">
            <motion.div
              initial={{ scale: 0.72, opacity: 0, y: 14 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 280, damping: 20 }}
              className="relative rounded-3xl p-2 bg-card/80 border border-cobalt/30 shadow-2xl shadow-cobalt/20 ring-4 ring-cobalt/10"
            >
              <AnimatedBrandLogo className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl" />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.35, ease: "easeOut" }}
              className="space-y-1.5"
            >
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                FinSight Agent
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground font-medium">
                Agentic AI Financial Advisor &amp; Portfolio Manager
              </p>
            </motion.div>

            {/* Subtle progress sweep line */}
            <div className="w-40 h-1 rounded-full bg-muted overflow-hidden mt-1">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 1.35, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: "left" }}
                className="h-full w-full bg-gradient-to-r from-cobalt via-sky-400 to-amber-400 rounded-full"
              />
            </div>

            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.65 }}
              transition={{ delay: 0.6, duration: 0.3 }}
              className="text-[11px] text-muted-foreground"
            >
              Tap anywhere to continue
            </motion.span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
