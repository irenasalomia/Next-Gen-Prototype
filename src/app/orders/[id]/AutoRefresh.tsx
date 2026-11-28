"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-checks the order every few seconds while we wait for Stripe's webhook. */
export default function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
