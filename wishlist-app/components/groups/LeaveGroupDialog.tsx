"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface LostGift {
  claim_id: string;
  item_name: string;
  person_name: string;
  is_purchased: boolean;
}

interface Props {
  groupId: string;
  onClose: () => void;
}

/** Leaving frees gifts you hadn't bought yet. For the ones you did buy, only you know if you're still giving them. */
export default function LeaveGroupDialog({ groupId, onClose }: Props) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [gifts, setGifts] = useState<LostGift[] | null>(null);
  const [freed, setFreed] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc("gifts_lost_by_leaving", { p_group_id: groupId }).then(({ data, error: dbError }) => {
      if (cancelled) return;
      if (dbError) setError("Couldn't check your gifts. Please try again.");
      else setGifts(data ?? []);
    });
    return () => { cancelled = true; };
  }, [supabase, groupId]);

  const unbought = (gifts ?? []).filter((g) => !g.is_purchased);
  const bought = (gifts ?? []).filter((g) => g.is_purchased);

  function setStillGiving(claimId: string, stillGiving: boolean) {
    setFreed((prev) => {
      const next = new Set(prev);
      if (stillGiving) next.delete(claimId);
      else next.add(claimId);
      return next;
    });
  }

  async function handleLeave() {
    setLoading(true);
    setError(null);
    const { error: dbError } = await supabase.rpc("leave_group", {
      p_group_id: groupId,
      p_free_claim_ids: [...freed],
    });
    if (dbError) {
      setError(
        dbError.message.includes("LAST_ADMIN")
          ? "You're the only admin left. Make someone else an admin first, or delete the group."
          : "Couldn't leave the group. Please try again."
      );
      setLoading(false);
      return;
    }
    router.push("/groups");
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Leave this group?</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 text-sm text-foreground max-h-[60vh] overflow-y-auto">
          <p>You won&apos;t see its members&apos; wishlists any more, and they won&apos;t see yours.</p>

          {unbought.length > 0 && (
            <div>
              <p>These gifts you claimed will be free for others again:</p>
              <ul className="list-disc pl-5 mt-1">
                {unbought.map((g) => (
                  <li key={g.claim_id}>{g.item_name} for {g.person_name}</li>
                ))}
              </ul>
            </div>
          )}

          {bought.map((g) => (
            <fieldset key={g.claim_id} className="bg-muted border border-border p-3">
              <legend className="sr-only">{g.item_name} for {g.person_name}</legend>
              <p>
                You already bought <strong>{g.item_name}</strong> for {g.person_name}. Are you still giving it?
              </p>
              <div className="flex flex-col gap-1.5 mt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name={g.claim_id}
                    checked={!freed.has(g.claim_id)}
                    onChange={() => setStillGiving(g.claim_id, true)}
                    className="size-4 accent-primary"
                  />
                  Yes, still giving it
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name={g.claim_id}
                    checked={freed.has(g.claim_id)}
                    onChange={() => setStillGiving(g.claim_id, false)}
                    className="size-4 accent-primary"
                  />
                  No, free it up for others
                </label>
              </div>
            </fieldset>
          ))}

          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose} disabled={loading} className="flex-1">
            Stay
          </Button>
          <Button variant="destructive" onClick={handleLeave} disabled={loading || gifts === null} className="flex-1">
            {loading ? "Leaving…" : "Leave group"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
