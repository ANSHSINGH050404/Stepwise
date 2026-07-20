"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Shell } from "@/components/Shell";
import { KeysModal, type EnvKeysBlock } from "@/components/KeysModal";
import {
  FadeItem,
  LoadingPulse,
  MotionButton,
  PageMotion,
  Stagger,
} from "@/components/motion";
import {
  api,
  ApiError,
  type ProjectSummary,
  type PublicUser,
} from "@/lib/api";

export default function ProjectsPage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [keysModal, setKeysModal] = useState<EnvKeysBlock[] | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const me = await api.me();
      setUser(me.user);
      const list = await api.listProjects();
      setProjects(list.projects);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        router.replace("/");
        return;
      }
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.createProject(name.trim());
      setName("");
      setKeysModal(
        created.environments.map((env) => ({
          name: env.name,
          keys: env.keys!,
        })),
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Shell user={null}>
        <LoadingPulse label="Loading projects…" />
      </Shell>
    );
  }

  return (
    <Shell user={user}>
      <PageMotion className="container">
        <div className="page-header">
          <div>
            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
            >
              Projects
            </motion.h1>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              Beta: up to 3 projects. Each gets <code>dev</code> +{" "}
              <code>prod</code> environments.
            </p>
          </div>
          <div className="stat-pills">
            <span className="stat-pill">
              <strong>{projects.length}</strong> / 3 used
            </span>
          </div>
        </div>

        {error ? (
          <motion.div
            className="error-banner"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
          >
            {error}
          </motion.div>
        ) : null}

        <motion.div
          className="card"
          style={{ marginBottom: "1.25rem" }}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
        >
          <form onSubmit={createProject} className="row">
            <div
              className="field"
              style={{ flex: 1, marginBottom: 0, minWidth: 200 }}
            >
              <label htmlFor="project-name">New project</label>
              <input
                id="project-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="my-app"
                maxLength={80}
              />
            </div>
            <MotionButton
              type="submit"
              className="btn btn-primary"
              disabled={busy || !name.trim()}
            >
              {busy ? "Creating…" : "Create project"}
            </MotionButton>
          </form>
        </motion.div>

        {projects.length === 0 ? (
          <motion.div
            className="empty card"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            No projects yet. Create one to mint <code>sk_</code> /{" "}
            <code>wk_</code> keys.
          </motion.div>
        ) : (
          <Stagger className="grid grid-2">
            {projects.map((p) => (
              <FadeItem key={p.id}>
                <Link href={`/projects/${p.id}`} className="card card-link">
                  <motion.div
                    whileHover={{ y: -3 }}
                    transition={{ type: "spring", stiffness: 350, damping: 22 }}
                  >
                    <div className="card-icon">◇</div>
                    <h3>{p.name}</h3>
                    <p className="muted mono">{p.slug}</p>
                    <div className="project-card-meta">
                      <span className="stat-pill">
                        <strong>{p.environments?.length ?? 2}</strong> envs
                      </span>
                      <span className="stat-pill">
                        {new Date(p.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </motion.div>
                </Link>
              </FadeItem>
            ))}
          </Stagger>
        )}
      </PageMotion>

      {keysModal ? (
        <KeysModal
          title="Project keys (shown once)"
          environments={keysModal}
          onClose={() => setKeysModal(null)}
        />
      ) : null}
    </Shell>
  );
}
