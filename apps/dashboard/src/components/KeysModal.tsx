"use client";

import { AnimatePresence, motion } from "framer-motion";
import { MotionButton } from "@/components/motion";

export interface KeysOnce {
  secretKey: string;
  workerToken: string;
}

export interface EnvKeysBlock {
  name: string;
  keys: KeysOnce;
}

export function KeysModal({
  title,
  environments,
  onClose,
}: {
  title: string;
  environments: EnvKeysBlock[];
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      <motion.div
        className="modal-backdrop"
        role="dialog"
        aria-modal="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        <motion.div
          className="modal"
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
          onClick={(e) => e.stopPropagation()}
        >
          <h2>{title}</h2>
          <p className="warn">
            Copy these keys now. The full values are shown only once — we store
            hashes only.
          </p>
          {environments.map((env, i) => (
            <motion.div
              key={env.name}
              style={{ marginBottom: "1rem" }}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.08 * i }}
            >
              <div className="section-title">{env.name}</div>
              <div className="key-block">
                <label>Secret key (trigger / tokens)</label>
                <code>{env.keys.secretKey}</code>
              </div>
              <div className="key-block">
                <label>Worker token</label>
                <code>{env.keys.workerToken}</code>
              </div>
            </motion.div>
          ))}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <MotionButton className="btn btn-primary" onClick={onClose}>
              I saved the keys
            </MotionButton>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
