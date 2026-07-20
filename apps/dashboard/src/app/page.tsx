"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Shell } from "@/components/Shell";
import {
  FadeItem,
  LoadingPulse,
  MotionButton,
  Stagger,
  easeOut,
} from "@/components/motion";
import { api, type PublicUser } from "@/lib/api";

const features = [
  {
    icon: "◈",
    title: "Control plane",
    body: "API + Postgres remember runs, memoized steps, sleeps, and wait tokens.",
  },
  {
    icon: "⬡",
    title: "Your workers",
    body: "Run TypeScript on your box with a worker token. No managed containers.",
  },
  {
    icon: "↻",
    title: "Replay-from-top",
    body: "On resume, run() starts again; completed steps return cached JSON.",
  },
  {
    icon: "▣",
    title: "Clear timeline",
    body: "Inspect every step, wait, and retry on a run — debug in minutes.",
  },
];

export default function HomePage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [githubEnabled, setGithubEnabled] = useState(false);

  useEffect(() => {
    api
      .me()
      .then((r) => {
        setUser(r.user);
        setGithubEnabled(r.githubOAuthEnabled);
        router.replace("/projects");
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, [router]);

  async function devLogin() {
    setBusy(true);
    setError(null);
    try {
      await api.devLogin({ email: "dev@localhost", name: "Dev User" });
      router.push("/projects");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Shell user={null}>
        <LoadingPulse label="Booting control plane…" />
      </Shell>
    );
  }

  return (
    <Shell user={user}>
      <section className="hero">
        <div className="hero-glow" />
        <motion.div
          className="orb"
          style={{
            width: 280,
            height: 280,
            background: "rgba(122, 162, 255, 0.35)",
            top: "10%",
            left: "15%",
          }}
          animate={{ x: [0, 30, 0], y: [0, 20, 0] }}
          transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="orb"
          style={{
            width: 220,
            height: 220,
            background: "rgba(167, 139, 250, 0.3)",
            top: "25%",
            right: "12%",
          }}
          animate={{ x: [0, -25, 0], y: [0, 30, 0] }}
          transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
        />

        <Stagger>
          <FadeItem>
            <div className="tagline">
              <motion.span
                className="tagline-pulse"
                animate={{ scale: [1, 1.35, 1], opacity: [1, 0.6, 1] }}
                transition={{ duration: 1.6, repeat: Infinity }}
              />
              durable TypeScript workflows
            </div>
          </FadeItem>
          <FadeItem>
            <h1>
              You run the worker.
              <br />
              <span className="accent-line">We remember every step.</span>
            </h1>
          </FadeItem>
          <FadeItem>
            <p>
              Code-first durable jobs with explicit <code>step.run</code>,{" "}
              <code>sleep</code>, and <code>waitForToken</code> — crash-safe
              progress, clear run timelines. Control plane hosted; workers on
              your machines.
            </p>
          </FadeItem>
          {error ? (
            <FadeItem>
              <div
                className="error-banner"
                style={{ maxWidth: 420, margin: "0 auto 1rem" }}
              >
                {error}
              </div>
            </FadeItem>
          ) : null}
          <FadeItem>
            <div className="row" style={{ justifyContent: "center" }}>
              <MotionButton
                className="btn btn-primary"
                disabled={busy}
                onClick={devLogin}
              >
                {busy ? "Signing in…" : "Dev login"}
              </MotionButton>
              <motion.a
                className="btn"
                href="/docs"
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.97 }}
              >
                SDK docs
              </motion.a>
              {githubEnabled ? (
                <motion.a
                  className="btn"
                  href={`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4100"}/auth/github`}
                  whileHover={{ scale: 1.03, y: -1 }}
                  whileTap={{ scale: 0.97 }}
                >
                  Continue with GitHub
                </motion.a>
              ) : null}
            </div>
          </FadeItem>
        </Stagger>
      </section>

      <div className="container">
        <Stagger className="grid grid-2" delay={0.2}>
          {features.map((f) => (
            <FadeItem key={f.title}>
              <motion.div
                className="card"
                whileHover={{ y: -4, borderColor: "rgba(122, 162, 255, 0.35)" }}
                transition={{ type: "spring", stiffness: 300, damping: 22 }}
              >
                <div className="card-icon">{f.icon}</div>
                <h3>{f.title}</h3>
                <p className="muted">{f.body}</p>
              </motion.div>
            </FadeItem>
          ))}
        </Stagger>

        <motion.p
          className="muted"
          style={{ textAlign: "center", marginTop: "2.5rem", fontSize: "0.85rem" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.8, duration: 0.5, ease: easeOut }}
        >
          Open source edge · hosted control plane · Inngest-shaped durability
        </motion.p>
      </div>
    </Shell>
  );
}
