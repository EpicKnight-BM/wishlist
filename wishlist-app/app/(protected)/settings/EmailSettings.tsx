"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

interface Preferences {
  changes: boolean;
  reminders: boolean;
}

const OPTIONS: { key: keyof Preferences; label: string; description: string }[] = [
  {
    key: "changes",
    label: "Changes",
    description: "When a gift you're getting is changed, removed or no longer needed, or you lose access to a group.",
  },
  {
    key: "reminders",
    label: "Reminders",
    description: "When you still have something to buy, and when one of your own lists is about to close.",
  },
];

export default function EmailSettings(initial: Preferences) {
  const supabase = createClient();
  const [preferences, setPreferences] = useState<Preferences>({
    changes: initial.changes,
    reminders: initial.reminders,
  });
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  async function handleChange(key: keyof Preferences, on: boolean) {
    const previous = preferences;
    const next = { ...preferences, [key]: on };
    setPreferences(next);
    setStatus("saving");
    const { error } = await supabase.rpc("set_email_preferences", {
      p_changes: next.changes,
      p_reminders: next.reminders,
    });
    if (error) setPreferences(previous);
    setStatus(error ? "failed" : "saved");
  }

  return (
    <div className="space-y-4 max-w-lg">
      {OPTIONS.map(({ key, label, description }) => (
        <label key={key} className="flex items-start gap-3 cursor-pointer text-foreground">
          <input
            type="checkbox"
            checked={preferences[key]}
            onChange={(e) => handleChange(key, e.target.checked)}
            disabled={status === "saving"}
            className="mt-1 size-4 accent-primary"
          />
          <span>
            {label}
            <span className="block text-sm text-muted-foreground">{description}</span>
          </span>
        </label>
      ))}
      <p role="status" className={`text-xs ${status === "failed" ? "text-destructive" : "text-muted-foreground"}`}>
        {status === "saved" && "Saved."}
        {status === "failed" && "Couldn't save. Please try again."}
      </p>
    </div>
  );
}
