"use client";

import { useEffect } from "react";
import {
  captureTokenFromUrl,
  clearSessionToken,
  getSessionTransport,
  installAuthFetchInterceptor,
  probeSession,
  setSessionTransport,
} from "@/lib/session-client";

// Install as early as possible (module evaluation happens during client
// hydration, before child effects such as session-resume navigations run).
if (typeof window !== "undefined") installAuthFetchInterceptor();

/**
 * Mounted once in the root layout.
 *
 *  - Patches `window.fetch` so same-origin requests (API calls, Next.js RSC
 *    navigations, link prefetches) carry the session token via whichever
 *    transport this browser accepts (header or query fallback).
 *  - Adopts a `?__st=` token from the URL (e.g. when the app was opened in a
 *    new tab from a locked-down preview frame) and strips it from the address.
 */
export function SessionBootstrap() {
  useEffect(() => {
    installAuthFetchInterceptor();
    const captured = captureTokenFromUrl();
    if (captured) {
      if (!getSessionTransport()) setSessionTransport("header");
      void probeSession(captured).then((found) => {
        if (!found) clearSessionToken();
      });
    }
  }, []);
  return null;
}
