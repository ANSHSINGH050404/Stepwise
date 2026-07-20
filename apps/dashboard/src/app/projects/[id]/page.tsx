"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Shell } from "@/components/Shell";
import { StatusBadge } from "@/components/StatusBadge";
import { KeysModal } from "@/components/KeysModal";
import {
  LoadingPulse,
  MotionButton,
  PageMotion,
} from "@/components/motion";
import {
  api,
  ApiError,
  type EnvironmentSummary,
  type ProjectSummary,
  type PublicUser,
  type RunSummary,
} from "@/lib/api";

export default function ProjectDetailPage() {
  const params = useParams();
  const projectId = params.id as string;
  const router = useRouter();

  const [user, setUser] = useState<PublicUser | null>(null);
  const [project, setProject] = useState<
    (ProjectSummary & { environments: EnvironmentSummary[] }) | null
  >(null);
  const [envName, setEnvName] = useState<"dev" | "prod">("dev");
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [taskId, setTaskId] = useState("hello-world");
  const [payloadText, setPayloadText] = useState('{\n  "name": "dashboard"\n}');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [keysModal, setKeysModal] = useState<{
    name: string;
    keys: { secretKey: string; workerToken: string };
  } | null>(null);

  const env = useMemo(
    () => project?.environments.find((e) => e.name === envName) ?? null,
    [project, envName],
  );

  const loadProject = useCallback(async () => {
    try {
      const me = await api.me();
      setUser(me.user);
      const p = await api.getProject(projectId);
      setProject(p.project);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        router.replace("/");
        return;
      }
      setError(e instanceof Error ? e.message : "Failed to load project");
    }
  }, [projectId, router]);

  const loadRuns = useCallback(async () => {
    if (!env) return;
    try {
      const r = await api.listRuns(projectId, env.id);
      setRuns(r.runs);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/");
    }
  }, [env, projectId, router]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  useEffect(() => {
    if (!env) return;
    void loadRuns();
    const t = setInterval(() => void loadRuns(), 2500);
    return () => clearInterval(t);
  }, [env, loadRuns]);

  async function onTrigger(e: React.FormEvent) {
    e.preventDefault();
    if (!env) return;
    setBusy(true);
    setError(null);
    try {
      let payload: unknown = {};
      try {
        payload = JSON.parse(payloadText || "{}");
      } catch {
        throw new Error("Payload must be valid JSON");
      }
      await api.trigger(projectId, env.id, taskId.trim(), { payload });
      await loadRuns();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Trigger failed");
    } finally {
      setBusy(false);
    }
  }

  async function onRotate() {
    if (!env || !project) return;
    if (
      !confirm(
        `Rotate keys for ${env.name}? Existing sk_/wk_ secrets stop working immediately.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.rotateKeys(project.id, env.id);
      setKeysModal({ name: env.name, keys: res.keys });
      await loadProject();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rotate failed");
    } finally {
      setBusy(false);
    }
  }

  if (!project) {
    return (
      <Shell user={user}>
        {error ? (
          <div className="empty">{error}</div>
        ) : (
          <LoadingPulse label="Loading project…" />
        )}
      </Shell>
    );
  }

  return (
    <Shell user={user}>
      <PageMotion className="container stack">
        <div className="page-header">
          <div>
            <p className="breadcrumb">
              <Link href="/projects">Projects</Link>
              <span>/</span>
              <span>{project.slug}</span>
            </p>
            <h1>{project.name}</h1>
          </div>
          <div className="tabs" role="tablist">
            {(["dev", "prod"] as const).map((n) => (
              <button
                key={n}
                type="button"
                className={`tab ${envName === n ? "active" : ""}`}
                onClick={() => setEnvName(n)}
                style={{ position: "relative" }}
              >
                {envName === n ? (
                  <motion.span
                    layoutId="env-pill"
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: 9,
                      background: "rgba(122, 162, 255, 0.18)",
                      border: "1px solid rgba(122, 162, 255, 0.25)",
                      zIndex: -1,
                    }}
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                ) : null}
                {n}
              </button>
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          {error ? (
            <motion.div
              key={error}
              className="error-banner"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              {error}
            </motion.div>
          ) : null}
        </AnimatePresence>

        {env ? (
          <motion.div
            className="card"
            key={env.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="section-title">Environment · {env.name}</div>
            <div className="row" style={{ gap: "1.5rem" }}>
              <div>
                <div className="muted" style={{ fontSize: "0.8rem" }}>
                  Secret key
                </div>
                <code>
                  {env.secretKeyPrefix}…{env.secretKeyLast4}
                </code>
              </div>
              <div>
                <div className="muted" style={{ fontSize: "0.8rem" }}>
                  Worker token
                </div>
                <code>
                  {env.workerTokenPrefix}…{env.workerTokenLast4}
                </code>
              </div>
              <div>
                <div className="muted" style={{ fontSize: "0.8rem" }}>
                  Concurrency
                </div>
                <span>{env.maxConcurrency}</span>
              </div>
              <MotionButton
                className="btn btn-danger"
                disabled={busy}
                onClick={onRotate}
              >
                Rotate keys
              </MotionButton>
            </div>
          </motion.div>
        ) : null}

        <div
          className="grid project-detail-grid"
          style={{ gridTemplateColumns: "1fr 1.2fr", gap: "1rem" }}
        >
          <motion.div
            className="card"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.05 }}
          >
            <div className="section-title">Trigger run</div>
            <form onSubmit={onTrigger}>
              <div className="field">
                <label htmlFor="taskId">Task id</label>
                <input
                  id="taskId"
                  value={taskId}
                  onChange={(e) => setTaskId(e.target.value)}
                  placeholder="hello-world"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="payload">Payload (JSON)</label>
                <textarea
                  id="payload"
                  value={payloadText}
                  onChange={(e) => setPayloadText(e.target.value)}
                />
              </div>
              <MotionButton
                type="submit"
                className="btn btn-primary"
                disabled={busy || !taskId.trim() || !env}
              >
                {busy ? "Triggering…" : "Trigger"}
              </MotionButton>
            </form>
            <p
              className="muted"
              style={{ marginTop: "0.75rem", fontSize: "0.85rem" }}
            >
              Worker must be registered for this env with the same task id.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 }}
          >
            <div
              className="row"
              style={{
                justifyContent: "space-between",
                marginBottom: "0.5rem",
              }}
            >
              <div className="section-title" style={{ margin: 0 }}>
                Runs
              </div>
              <span className="muted" style={{ fontSize: "0.8rem" }}>
                live · 2.5s
              </span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>Task</th>
                    <th>Attempt</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="empty">
                        No runs yet
                      </td>
                    </tr>
                  ) : (
                    runs.map((r, i) => (
                      <motion.tr
                        key={r.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(i * 0.03, 0.3) }}
                      >
                        <td>
                          <StatusBadge status={r.status} />
                        </td>
                        <td>
                          <Link
                            href={`/projects/${projectId}/runs/${r.id}?env=${envName}`}
                          >
                            <code>{r.taskId}</code>
                          </Link>
                        </td>
                        <td>{r.attempt}</td>
                        <td className="muted">
                          {new Date(r.createdAt).toLocaleString()}
                        </td>
                      </motion.tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </motion.div>
        </div>
      </PageMotion>

      {keysModal ? (
        <KeysModal
          title={`Rotated keys · ${keysModal.name}`}
          environments={[keysModal]}
          onClose={() => setKeysModal(null)}
        />
      ) : null}
    </Shell>
  );
}
