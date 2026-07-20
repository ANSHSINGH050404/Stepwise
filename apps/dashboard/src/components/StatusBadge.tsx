"use client";

import { motion } from "framer-motion";

export function StatusBadge({ status }: { status: string }) {
  const cls = `badge badge-${status}`;
  return (
    <motion.span
      className={cls}
      layout
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 380, damping: 22 }}
    >
      {status}
    </motion.span>
  );
}
