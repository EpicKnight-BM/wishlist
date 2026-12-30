"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { GiftNotice } from "@/lib/types";
import { Button } from "@/components/ui/button";

/** Same wording as the email (lib/email/notifications.ts) */
function heading({ reason, place }: GiftNotice): string {
  if (place && reason === "removed_from_group") return `You're no longer in ${place}`;
  if (place && reason === "group_deleted") return `${place} was deleted`;
  if (place && reason === "list_unshared") return `You can no longer see ${place}`;
  return "You no longer have access to a list";
}

/** Gifts that were freed because the giver lost access. Shown until dismissed, one box per reason. */
export default function GiftNotices({ notices }: { notices: GiftNotice[] }) {
  const groups = new Map<string, GiftNotice[]>();
  for (const notice of notices) {
    const title = heading(notice);
    groups.set(title, [...(groups.get(title) ?? []), notice]);
  }

  return [...groups].map(([title, group]) => <NoticeBox key={title} title={title} notices={group} />);
}

function NoticeBox({ title, notices }: { title: string; notices: GiftNotice[] }) {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(false);

  async function handleDismiss() {
    setLoading(true);
    await supabase.from("gift_notices").delete().in("id", notices.map((n) => n.id));
    setLoading(false);
    router.refresh();
  }

  return (
    <div className="bg-muted border border-border p-4 text-sm text-foreground space-y-2">
      <p className="font-medium">{title}</p>
      <p>You don&apos;t need to get these any more:</p>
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
