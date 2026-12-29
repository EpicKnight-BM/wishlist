"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { GiftNotice } from "@/lib/types";
import { Button } from "@/components/ui/button";

/** Gifts that were freed because the giver lost access to the list. Shown until dismissed. */
export default function GiftNotices({ notices }: { notices: GiftNotice[] }) {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(false);

  if (notices.length === 0) return null;

  async function handleDismiss() {
    setLoading(true);
    await supabase.from("gift_notices").delete().in("id", notices.map((n) => n.id));
    setLoading(false);
    router.refresh();
  }

  return (
    <div className="bg-muted border border-border p-4 text-sm text-foreground space-y-2">
      <p className="font-medium">You don&apos;t need to get these any more</p>
      <p>You no longer have access to the list, so they were freed up for others:</p>
      <ul className="list-disc pl-5">
        {notices.map((n) => (
          <li key={n.id}>{n.item_name} for {n.person_name}</li>
        ))}
      </ul>
      <Button variant="outline" size="xs" onClick={handleDismiss} disabled={loading}>
        Got it
      </Button>
    </div>
  );
}
