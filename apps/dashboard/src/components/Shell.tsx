"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { api, type PublicUser } from "@/lib/api";
import { MotionButton } from "@/components/motion";

export function Shell({
  user,
  children,
}: {
  user: PublicUser | null;
  children: React.ReactNode;
}) {
  const router = useRouter();

  async function logout() {
    try {
      await api.logout();
    } catch {
      /* ignore */
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="shell">
      <motion.header
        className="topbar"
        initial={{ y: -16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      >
        <Link href={user ? "/projects" : "/"} className="brand">
          <motion.span
            className="brand-mark"
            whileHover={{ rotate: 12, scale: 1.06 }}
            transition={{ type: "spring", stiffness: 300, damping: 16 }}
          />
          <span>
            Stepwise
            <span className="brand-sub"> control</span>
          </span>
        </Link>
        <div className="topbar-right">
          <Link href="/docs" className="btn btn-ghost">
            SDK docs
          </Link>
          {user ? (
            <>
              <span className="user-chip">
                <span className="user-dot" />
                {user.email ?? user.name ?? "Signed in"}
              </span>
              <Link href="/projects" className="btn btn-ghost">
                Projects
              </Link>
              <MotionButton className="btn" onClick={logout}>
                Log out
              </MotionButton>
            </>
          ) : null}
        </div>
      </motion.header>
      {children}
    </div>
  );
}
