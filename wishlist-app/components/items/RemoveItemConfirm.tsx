"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

interface Props {
  itemId: string;
  /** False when removing from someone else's list, e.g. a child you manage */
  isForYou: boolean;
  onCancel: () => void;
}

/** Asks before removing an item. Hints when someone has already bought it, never when it's only claimed. */
export default function RemoveItemConfirm({ itemId, isForYou, onCancel }: Props) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [bought, setBought] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc("item_is_bought", { p_item_id: itemId }).then(({ data, error: dbError }) => {
      if (cancelled) return;
      if (dbError) setError("Couldn't check this item. Please try again.");
      else setBought(Boolean(data));
    });
    return () => { cancelled = true; };
  }, [supabase, itemId]);

  async function handleRemove() {
    setLoading(true);
    setError(null);
    const { error: dbError } = await supabase.rpc("remove_item", { p_item_id: itemId });
    if (dbError) {
      setError("Couldn't remove this item. Please try again.");
      setLoading(false);
      return;
    }
    router.refresh();
  }

  if (bought === null && !error) return null;

  return (
    <div role="alertdialog" aria-label="Remove this item?" className="bg-muted border border-border p-3 text-sm text-foreground">
      <p className="font-medium">Remove this item?</p>
      {bought && (
        <p className="mt-1">{isForYou ? "🎁 Someone may already have this for you." : "🎁 Someone has already bought this."}</p>
      )}
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
      <div className="flex gap-2 mt-3">
        <Button variant="outline" size="sm" onClick={onCancel} disabled={loading} className="flex-1">
          Keep it
        </Button>
        <Button
          variant="destructive"
          size="sm"
          onClick={handleRemove}
          disabled={loading || bought === null}
          className="flex-1"
        >
          {loading ? "Removing…" : bought ? "Remove anyway" : "Remove"}
        </Button>
      </div>
    </div>
  );
}
