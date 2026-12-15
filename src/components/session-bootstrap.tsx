"use client";

import { useEffect } from "react";
import { installAuthFetchInterceptor } from "@/lib/session-client";

// Install as early as possible (module evaluation happens during client
// hydration, before child effects such as session-resume navigations run).
if (typeof window !== "undefined") installAuthFetchInterceptor();

/**
 * Mounted once in the root layout. Patches `window.fetch` so same-origin
 * requests (our API calls, Next.js RSC navigations and link prefetches) carry
 * the Bearer session token when cookies are blocked (embedded preview frames).
 */
export function SessionBootstrap() {
  useEffect(() => {
    installAuthFetchInterceptor();
  }, []);
  return null;
}
