"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { ItemChange } from "@/lib/item-changes";
import { Button } from "@/components/ui/button";

interface Props {
  claimId: string;
  changes: ItemChange[];
}

/** Shows a giver exactly what the owner changed since they claimed the item. */
export default function ItemChangesNote({ claimId, changes }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(false);

  if (changes.length === 0) return null;

  async function handleGotIt() {
    setLoading(true);
    await supabase.rpc("acknowledge_item_changes", { p_claim_id: claimId });
    setLoading(false);
    router.refresh();
  }

  return (
    <div className="bg-muted border border-border p-3 text-sm text-foreground space-y-2">
      <p className="font-medium">Changed since you claimed it</p>
      <ul className="space-y-1">
        {changes.map((c) => (
          <li key={c.label} className="break-words">
            {c.label}: <s className="text-muted-foreground">{c.from}</s> → <strong>{c.to}</strong>
          </li>
        ))}
      </ul>
      <Button variant="outline" size="xs" onClick={handleGotIt} disabled={loading}>
        Got it
      </Button>
    </div>
  );
}
