import "server-only";
import { redirect } from "next/navigation";
import { getSessionUser, homeFor } from "@/lib/auth";
import type { SessionUser } from "@/lib/types";

/**
 * Server-component guard: ensures a signed-in user with the given role,
 * otherwise redirects to /login (or the other portal).
 */
export async function requirePortal(role: "OWNER" | "TENANT"): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login`);
  if (user.role !== role) redirect(homeFor(user.role));
  return user;
}
