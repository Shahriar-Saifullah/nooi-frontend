/**
 * Opening the planner from public pages — lib/startPlanner.ts
 * ============================================================================
 * "Start Design" (Home Planner) and "Open Studio" (Design Studio) go straight
 * to a new planner project for a signed-in user, and to sign-up first for a
 * guest, who is brought back here after signing in (client brief, bug #1/#12).
 */

import { getCurrentUser } from "@/lib/api/auth";

const AFTER_AUTH_KEY = "nooi-after-auth";

/** The dashboard opens "New project" with this name filled in. */
export function newProjectHref(name?: string): string {
  const n = (name ?? "").trim().slice(0, 80);
  return `/dashboard?new=1${n ? `&name=${encodeURIComponent(n)}` : ""}`;
}

/** A same-site path only (no "//evil.com"). */
export function safeNext(v: string | null | undefined): string | null {
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : null;
}

export function rememberAfterAuth(path: string) {
  try { localStorage.setItem(AFTER_AUTH_KEY, JSON.stringify({ path, at: Date.now() })); } catch { /* private mode */ }
}

/** The page a guest was heading to before signing up (kept for a day), once. */
export function takeAfterAuth(): string | null {
  try {
    const raw = localStorage.getItem(AFTER_AUTH_KEY);
    localStorage.removeItem(AFTER_AUTH_KEY);
    const v = raw ? JSON.parse(raw) as { path?: string; at?: number } : null;
    return v && Date.now() - Number(v.at) < 24 * 3600_000 ? safeNext(v.path) : null;
  } catch { return null; }
}

/** Signed in → new project; guest → sign up, then back to the new project. */
export async function startPlanner(push: (href: string) => void, name?: string) {
  const target = newProjectHref(name);
  const me = await getCurrentUser().catch(() => null);
  if (me && me.success) { push(target); return; }
  rememberAfterAuth(target);
  push(`/authpage/signup?next=${encodeURIComponent(target)}`);
}
