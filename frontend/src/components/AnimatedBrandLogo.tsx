import { useId } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface AnimatedBrandLogoProps {
  className?: string;
  animate?: boolean;
}

export const AnimatedBrandLogo = ({
  className,
  animate = true,
}: AnimatedBrandLogoProps) => {
  const uid = useId().replace(/:/g, "");
  const bgId = `bgGrad-${uid}`;
  const goldId = `goldGrad-${uid}`;

  const bars = [
    { x: 14, y: 36, height: 14, fill: "#93C5FD", opacity: 0.85, delay: 0.1 },
    { x: 24, y: 29, height: 21, fill: "#BFDBFE", opacity: 0.92, delay: 0.2 },
    { x: 34, y: 24, height: 26, fill: "#FFFFFF", opacity: 0.95, delay: 0.3 },
    { x: 44, y: 17, height: 33, fill: `url(#${goldId})`, opacity: 1, delay: 0.4 },
  ];

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={cn("select-none", className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#14234B" />
          <stop offset="100%" stopColor="#1E4FD8" />
        </linearGradient>
        <linearGradient id={goldId} x1="16" y1="42" x2="48" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#FDE68A" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="14" fill={`url(#${bgId})`} />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="13.25"
        stroke="#60A5FA"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />

      {/* Animated Market Bars */}
      {bars.map((bar, idx) => (
        <motion.rect
          key={idx}
          x={bar.x}
          y={bar.y}
          width="6"
          height={bar.height}
          rx="2"
          fill={bar.fill}
          fillOpacity={bar.opacity}
          style={{ transformOrigin: `${bar.x + 3}px 50px` }}
          initial={animate ? { scaleY: 0, opacity: 0 } : false}
          animate={{ scaleY: 1, opacity: bar.opacity }}
          transition={{
            duration: 0.42,
            delay: bar.delay,
            ease: [0.22, 1, 0.36, 1],
          }}
        />
      ))}

      {/* Upward Trendline & Arrowhead */}
      <motion.path
        d="M13 31 L25 23 L35 26 L49 13"
        stroke="#FBBF24"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={animate ? { pathLength: 0, opacity: 0 } : false}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.55, delay: 0.45, ease: "easeOut" }}
      />
      <motion.path
        d="M42.5 13 H49.5 V20"
        stroke="#FBBF24"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={animate ? { pathLength: 0, opacity: 0 } : false}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.3, delay: 0.85, ease: "easeOut" }}
      />
    </svg>
  );
};
