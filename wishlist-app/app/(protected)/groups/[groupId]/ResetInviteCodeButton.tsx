"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

interface Props {
  groupId: string;
}

export default function ResetInviteCodeButton({ groupId }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReset() {
    setLoading(true);
    setError(null);

    const { error: dbError } = await supabase.rpc("reset_invite_code", { p_group_id: groupId });

    setLoading(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    setConfirming(false);
    router.refresh();
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4 mt-1"
      >
        Reset invite code
      </button>
    );
  }

  return (
    <div className="mt-2 space-y-2 max-w-48">
      <p>The current code and any invite links already sent will stop working.</p>
      {error && <p className="text-destructive">{error}</p>}
      <div className="flex justify-end gap-1">
        <Button
          variant="outline"
          size="xs"
          disabled={loading}
          onClick={() => { setConfirming(false); setError(null); }}
        >
          Cancel
        </Button>
        <Button size="xs" disabled={loading} onClick={handleReset}>
          {loading ? "Resetting…" : "Reset"}
        </Button>
      </div>
    </div>
  );
}
