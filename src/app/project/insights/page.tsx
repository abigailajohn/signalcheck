"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/ui";
import { reviewOf, useStore } from "@/lib/store";

export default function InsightsIndex() {
  const s = useStore();
  const router = useRouter();
  useEffect(() => {
    if (!s.loaded) return;
    const list = s.analysis?.insights ?? [];
    if (!list.length) return router.replace("/project/new");
    const first = list.find((i) => reviewOf(s, i.id).status === "pending") ?? list[0];
    router.replace(`/project/insights/${first.id}`);
  }, [s, router]);
  return <Shell>{null}</Shell>;
}
