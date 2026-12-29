"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

interface Props {
  itemId: string;
  received: boolean;
  /** False for a child's list you manage */
  isForYou: boolean;
  /** Once the occasion has come, having it is expected, so there's nothing to warn about */
  occasionPassed: boolean;
}

/** "I got this": the owner has the item now, from anyone. Givers see it's no longer needed. */
export default function ReceivedToggle({ itemId, received, isForYou, occasionPassed }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function save(next: boolean, confirmed: boolean) {
    setLoading(true);
    setError(false);
    if (next && !confirmed && !occasionPassed) {
      const { data: bought, error: checkError } = await supabase.rpc("item_is_bought", { p_item_id: itemId });
      if (checkError || bought) {
        if (checkError) setError(true);
        else setConfirming(true);
        setLoading(false);
        return;
      }
    }
    const { error: dbError } = await supabase.rpc("set_item_received", { p_item_id: itemId, p_received: next });
    setLoading(false);
    setConfirming(false);
    if (dbError) setError(true);
    router.refresh();
  }

  return (
    <div className="space-y-2">
      {received ? (
        <div className="flex items-center justify-between gap-2 text-sm text-foreground">
          <span>✅ {isForYou ? "You have this" : "Received"}</span>
          <Button variant="ghost" size="xs" onClick={() => save(false, true)} disabled={loading}>
            Undo
          </Button>
        </div>
      ) : confirming ? (
        <div className="bg-muted border border-border p-3 text-sm text-foreground">
          <p>
            {isForYou ? "🎁 Someone may already have this for you." : "🎁 Someone has already bought this."} Mark it
            as received anyway?
          </p>
          <div className="flex gap-2 mt-3">
            <Button variant="outline" size="sm" onClick={() => setConfirming(false)} disabled={loading} className="flex-1">
              Not yet
            </Button>
            <Button size="sm" onClick={() => save(true, true)} disabled={loading} className="flex-1">
              Yes, got it
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" size="sm" onClick={() => save(true, false)} disabled={loading}>
          {isForYou ? "I got this" : "Got this"}
        </Button>
      )}
      {error && <p role="alert" className="text-xs text-destructive">That didn&apos;t work. Please try again.</p>}
    </div>
  );
}
