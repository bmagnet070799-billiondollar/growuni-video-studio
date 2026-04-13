"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Root page — immediately redirects to /dashboard.
 * The dashboard layout handles auth; unauthenticated users are sent to /login.
 */
export default function RootPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/dashboard");
  }, [router]);

  return (
    <div className="flex h-screen items-center justify-center bg-background">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-surface-border border-t-accent" />
    </div>
  );
}
