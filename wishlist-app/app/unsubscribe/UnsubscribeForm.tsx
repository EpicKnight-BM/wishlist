"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

interface Props {
  token: string;
  topic: "changes" | "reminders";
}

const TOPICS = { changes: "emails about changes to your gifts and groups", reminders: "reminder emails" };

export default function UnsubscribeForm({ token, topic }: Props) {
  const [state, setState] = useState<"ask" | "saving" | "done" | "failed">("ask");

  async function handleStop() {
    setState("saving");
    const query = new URLSearchParams({ token, topic });
    const response = await fetch(`/api/unsubscribe?${query}`, { method: "POST" }).catch(() => null);
    setState(response?.ok ? "done" : "failed");
  }

  if (state === "done") return <p role="status">Done. You won&apos;t get {TOPICS[topic]} any more.</p>;

  return (
    <>
      <p>Stop getting {TOPICS[topic]}?</p>
      {state === "failed" && (
        <p role="alert" className="text-sm text-destructive">That didn&apos;t work. Please try again.</p>
      )}
      <Button onClick={handleStop} disabled={state === "saving"}>
        {state === "saving" ? "Saving…" : "Stop these emails"}
      </Button>
    </>
  );
}
