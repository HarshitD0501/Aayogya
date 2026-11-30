"use client";

import { memo, useMemo } from "react";
import { motion, useReducedMotion } from "motion/react";

/**
 * Animated text shimmer ported from Aanya / AI Elements for the pre-connect
 * status prompt above the floating control dock.
 */
function VoiceShimmerComponent({ children, className = "", duration = 2, spread = 2 }) {
  const shouldReduceMotion = useReducedMotion();
  const dynamicSpread = useMemo(
    () => (typeof children === "string" ? children.length : 28) * spread,
    [children, spread]
  );

  if (shouldReduceMotion) {
    return <p className={`sahayak-shimmer-static ${className}`.trim()}>{children}</p>;
  }

  return (
    <motion.p
      initial={{ backgroundPosition: "100% center" }}
      animate={{ backgroundPosition: "0% center" }}
      transition={{ repeat: Infinity, duration, ease: "linear" }}
      style={{ "--sahayak-spread": `${dynamicSpread}px` }}
      className={`sahayak-shimmer ${className}`.trim()}
    >
      {children}
    </motion.p>
  );
}

const VoiceShimmer = memo(VoiceShimmerComponent);
export default VoiceShimmer;
