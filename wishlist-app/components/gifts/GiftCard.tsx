"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { itemChanges } from "@/lib/item-changes";
import { formatPrice } from "@/lib/money";
import type { MyGift } from "@/lib/types";
import ClaimNote from "@/components/items/ClaimNote";
import ItemChangesNote from "@/components/items/ItemChangesNote";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface Props {
  gift: MyGift;
}

/** The occasion passed and the list closed before this was ticked off */
const isListClosed = (gift: MyGift) => gift.wishlist_id === null && gift.list_closed_at !== null;

/** What happened to the gift on the owner's side, if anything */
function giftNote(gift: MyGift): string | null {
  const name = gift.person_name;
  // Comes first: whatever happened to the list, there's nothing left to give
  if (gift.received_at) return `${name} has this now.`;
  if (gift.list_deleted_at) {
    const date = new Date(gift.list_deleted_at).toLocaleDateString();
    return `${name} deleted this list on ${date}. It's up to you whether you still give it.`;
  }
  if (gift.removed_at) {
    return gift.is_secret_gift ? "The person who suggested this removed it." : `${name} removed this from the list.`;
  }
  if (isListClosed(gift)) return `${name}'s list has closed. Keep this here if you still have to give it.`;
  if (!gift.can_open_list) return `You no longer have access to ${name}'s list.`;
  return null;
}

export default function GiftCard({ gift }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function save(action: PromiseLike<{ error: unknown }>) {
    setLoading(true);
    setError(false);
    const { error: dbError } = await action;
    if (dbError) setError(true);
    setLoading(false);
    router.refresh();
  }

  const setPurchased = (isPurchased: boolean) =>
    save(supabase.from("claims").update({ is_purchased: isPurchased }).eq("id", gift.claim_id));
  const drop = () => save(supabase.from("claims").delete().eq("id", gift.claim_id));

  const changes = itemChanges(gift.seen_item, gift);
  const tooMany = gift.total_claimed > gift.quantity;
  const received = gift.received_at !== null;
  const listClosed = isListClosed(gift);
  const note = giftNote(gift);
  // Nothing left to change your mind about, only to tidy up
  const settled = received || gift.removed_at !== null || !gift.can_open_list;

  return (
    <Card size="sm">
      <CardContent className="space-y-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-foreground break-words min-w-0">{gift.name}</h3>
            {gift.is_secret_gift && <Badge variant="secondary">🤫 Secret</Badge>}
          </div>
          {gift.description && <p className="text-sm text-muted-foreground mt-0.5">{gift.description}</p>}
          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1 text-xs text-muted-foreground">
            {gift.price != null && (
              <span className="font-medium text-foreground">{formatPrice(gift.price, gift.currency)}</span>
            )}
            {gift.quantity_claimed > 1 && <span>You&apos;re getting {gift.quantity_claimed}</span>}
            {gift.url && (
              <a href={gift.url} target="_blank" rel="noopener noreferrer" className="text-primary-text hover:underline">
                View product ↗
              </a>
            )}
            {gift.can_open_list && gift.wishlist_id && (
              <Link href={`/wishlists/${gift.wishlist_id}`} className="text-primary-text hover:underline">
                {gift.wishlist_title} →
              </Link>
            )}
          </div>
        </div>

        {note && <p className="bg-muted border border-border p-3 text-sm text-foreground">{note}</p>}
        <ItemChangesNote claimId={gift.claim_id} changes={changes} />
        {tooMany && !received && !gift.removed_at && (
          <p className="bg-muted border border-border p-3 text-sm text-foreground">
            {gift.person_name} now wants {gift.quantity}, but {gift.total_claimed} are being given.
          </p>
        )}

        {/* Once the gift is off the list, there are no other givers left to read it */}
        {gift.can_open_list && !settled && (
          <ClaimNote claimId={gift.claim_id} note={gift.notes} ownerName={gift.person_name} />
        )}

        {error && <p role="alert" className="text-xs text-destructive">That didn&apos;t work. Please try again.</p>}

        <div className="flex flex-wrap gap-2">
          {!gift.is_purchased && !received && (
            <Button size="sm" onClick={() => setPurchased(true)} disabled={loading}>
              I bought it
            </Button>
          )}
          {gift.is_purchased && !settled && (
            <Button variant="ghost" size="sm" onClick={() => setPurchased(false)} disabled={loading} className="px-0">
              Undo &quot;bought&quot;
            </Button>
          )}
          {(settled || !gift.is_purchased) && (
            <Button variant="ghost" size="sm" onClick={drop} disabled={loading} className="px-2">
              {received || listClosed ? "Clear" : gift.is_purchased ? "Not giving it" : "Changed my mind"}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
