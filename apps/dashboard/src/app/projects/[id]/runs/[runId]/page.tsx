"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Shell } from "@/components/Shell";
import { StatusBadge } from "@/components/StatusBadge";
import { LoadingPulse, PageMotion } from "@/components/motion";
import {
  api,
  ApiError,
  type PublicUser,
  type RunDetail,
} from "@/lib/api";

export default function RunDetailPage() {
  return (
    <Suspense fallback={<LoadingPulse label="Loading run…" />}>
      <RunDetailInner />
    </Suspense>
  );
}

function RunDetailInner() {
  const params = useParams();
  const search = useSearchParams();
  const router = useRouter();
  const projectId = params.id as string;
  const runId = params.runId as string;
  const envHint = (search.get("env") as "dev" | "prod" | null) ?? "dev";

  const [user, setUser] = useState<PublicUser | null>(null);
  const [run, setRun] = useState<RunDetail | null>(null);
  const [envId, setEnvId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const me = await api.me();
      setUser(me.user);
      const p = await api.getProject(projectId);
      const env =
        p.project.environments.find((e) => e.name === envHint) ??
        p.project.environments[0];
      if (!env) throw new Error("No environment");
      setEnvId(env.id);
      const r = await api.getRun(projectId, env.id, runId);
      setRun(r.run);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        router.replace("/");
        return;
      }
      setError(e instanceof Error ? e.message : "Failed to load run");
    }
  }, [projectId, runId, envHint, router]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 2000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <Shell user={user}>
      <PageMotion className="container stack">
        <div className="page-header">
          <div>
            <p className="breadcrumb">
              <Link href="/projects">Projects</Link>
              <span>/</span>
              <Link href={`/projects/${projectId}`}>project</Link>
              <span>/</span>
              <span>run</span>
            </p>
            <h1 className="mono" style={{ fontSize: "1.05rem", wordBreak: "break-all" }}>
              {runId}
            </h1>
          </div>
          <AnimatePresence mode="wait">
            {run ? (
              <motion.div
                key={run.status}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
              >
                <StatusBadge status={run.status} />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {error ? <div className="error-banner">{error}</div> : null}

        {!run ? (
          <LoadingPulse label="Loading run…" />
        ) : (
          <>
            <motion.div
              className="card"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div className="row" style={{ gap: "1.5rem" }}>
                <div>
                  <div className="muted" style={{ fontSize: "0.8rem" }}>
                    Task
                  </div>
                  <code>{run.taskId}</code>
                </div>
                <div>
                  <div className="muted" style={{ fontSize: "0.8rem" }}>
                    Attempt
                  </div>
                  {run.attempt}
                </div>
                <div>
                  <div className="muted" style={{ fontSize: "0.8rem" }}>
                    Created
                  </div>
                  {new Date(run.createdAt).toLocaleString()}
                </div>
                {run.wakeAt ? (
                  <div>
                    <div className="muted" style={{ fontSize: "0.8rem" }}>
                      Wake at
                    </div>
                    {new Date(run.wakeAt).toLocaleString()}
                  </div>
                ) : null}
              </div>
            </motion.div>

            <div
              className="grid run-detail-grid"
              style={{ gridTemplateColumns: "1fr 1fr" }}
            >
              <motion.div
                className="card"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.05 }}
              >
                <div className="section-title">Payload</div>
                <pre className="pre">
                  {JSON.stringify(run.payload, null, 2)}
                </pre>
              </motion.div>
              <motion.div
                className="card"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.08 }}
              >
                <div className="section-title">
                  {run.error ? "Error" : "Output"}
                </div>
                <pre className="pre">
                  {JSON.stringify(run.error ?? run.output, null, 2)}
                </pre>
              </motion.div>
            </div>

            <motion.div
              className="card"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12 }}
            >
              <div className="section-title">Step timeline</div>
              {run.steps.length === 0 ? (
                <div className="empty">No steps yet</div>
              ) : (
                <div className="timeline">
                  {run.steps.map((s, i) => (
                    <motion.div
                      key={s.id}
                      className={`timeline-item ${s.status}`}
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.05 * i }}
                    >
                      <div className="row" style={{ gap: "0.75rem" }}>
                        <strong className="mono">{s.stepId}</strong>
                        <StatusBadge status={s.status} />
                        <span
                          className="muted"
                          style={{ fontSize: "0.85rem" }}
                        >
                          attempt {s.attempt}
                        </span>
                      </div>
                      {s.output != null ? (
                        <pre className="pre" style={{ marginTop: "0.5rem" }}>
                          {JSON.stringify(s.output, null, 2)}
                        </pre>
                      ) : null}
                      {s.completedAt ? (
                        <div
                          className="muted"
                          style={{ fontSize: "0.8rem", marginTop: "0.35rem" }}
                        >
                          completed{" "}
                          {new Date(s.completedAt).toLocaleString()}
                        </div>
                      ) : null}
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>

            {envId ? (
              <p className="muted" style={{ fontSize: "0.8rem" }}>
                Live refresh 2s · env {envHint}
              </p>
            ) : null}
          </>
        )}
      </PageMotion>
    </Shell>
  );
}
