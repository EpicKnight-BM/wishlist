"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Item, Claim, User } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { IconX, IconMinus, IconPencil, IconPlus, IconStar, IconStarFilled } from "@tabler/icons-react";
import Avatar from "@/components/Avatar";
import { itemChanges } from "@/lib/item-changes";
import { formatPrice } from "@/lib/money";
import ClaimNote from "./ClaimNote";
import EditItemForm from "./EditItemForm";
import ItemChangesNote from "./ItemChangesNote";
import ReceivedToggle from "./ReceivedToggle";
import RemoveItemConfirm from "./RemoveItemConfirm";

interface Props {
  item: Item;
  claims: (Claim & { users: User })[];
  currentUserId: string;
  isOwner: boolean;
  ownerName: string;
  /** The owner, or whoever manages the owner's profile */
  canManageList: boolean;
  occasionPassed: boolean;
}

export default function ItemCard({ item, claims, currentUserId, isOwner, ownerName, canManageList, occasionPassed }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [claimQty, setClaimQty] = useState(1);

  const totalClaimed = claims.reduce((sum, c) => sum + c.quantity_claimed, 0);
  const myClaim = claims.find((c) => c.claimed_by_user_id === currentUserId);
  const available = item.quantity - totalClaimed;
  const qtyToClaim = Math.max(1, Math.min(claimQty, available));

  // Runs one claim change, then reloads the list so everyone's latest claims show.
  async function save(action: PromiseLike<{ error: { message: string } | null }>) {
    setLoading(true);
    setError(null);
    const { error: dbError } = await action;
    if (dbError) {
      setError(
        dbError.message.includes("ITEM_TAKEN")
          ? "Someone just claimed this. The list now shows what's left."
          : dbError.message.includes("ITEM_REMOVED")
            ? "This item was just removed from the list."
            : dbError.message.includes("ITEM_RECEIVED")
              ? `${ownerName} has this now.`
            : "That didn't work. Please try again."
      );
    }
    setLoading(false);
    router.refresh();
  }

  async function handleClaim() {
    await save(
      supabase.from("claims").insert({
        item_id: item.id,
        claimed_by_user_id: currentUserId,
        quantity_claimed: qtyToClaim,
      })
    );
    setClaimQty(1);
  }

  async function handleUnclaim() {
    if (!myClaim) return;
    await save(supabase.from("claims").delete().eq("id", myClaim.id));
  }

  async function handleSetPurchased(isPurchased: boolean) {
    if (!myClaim) return;
    await save(supabase.from("claims").update({ is_purchased: isPurchased }).eq("id", myClaim.id));
  }

  const handleSetMostWanted = (mostWanted: boolean) =>
    save(supabase.from("items").update({ most_wanted: mostWanted }).eq("id", item.id));

  // Secret gifts belong to the giver who added them, everything else to the list's owner
  const isRemoved = Boolean(item.removed_at);
  const isReceived = Boolean(item.received_at);
  const canEdit = !isRemoved && (item.is_secret_gift ? item.added_by_user_id === currentUserId : canManageList);

  return (
    <Card size="sm">
      <CardContent className="space-y-3">
        {/* Item header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold text-foreground truncate">{item.name}</h3>
              {item.is_secret_gift && (
                <Badge variant="secondary" className="shrink-0">🤫 Secret</Badge>
              )}
              {item.most_wanted && !isRemoved && (
                <Badge className="shrink-0">⭐ Most wanted</Badge>
              )}
            </div>
            {item.description && (
              <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">{item.description}</p>
            )}
            <div className="flex flex-wrap gap-3 mt-1 text-xs text-muted-foreground">
              {item.price != null && (
                <span className="font-medium text-foreground">{formatPrice(item.price, item.currency)}</span>
              )}
              {item.quantity > 1 && <span>Qty: {item.quantity}</span>}
              {item.get_by_label && <span>By: {item.get_by_label}</span>}
            </div>
          </div>

          {canEdit && !editing && (
            <div className="flex shrink-0 -mr-2">
              {!item.is_secret_gift && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => handleSetMostWanted(!item.most_wanted)}
                  disabled={loading}
                  title="Most wanted"
                  aria-label="Most wanted"
                  aria-pressed={item.most_wanted}
                >
                  {item.most_wanted ? <IconStarFilled /> : <IconStar />}
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => { setEditing(true); setRemoving(false); }}
                disabled={loading}
                title="Edit item"
                aria-label="Edit item"
              >
                <IconPencil />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setRemoving(true)}
                disabled={loading}
                title="Remove item"
                aria-label="Remove item"
              >
                <IconX />
              </Button>
            </div>
          )}
        </div>

        {editing && <EditItemForm item={item} isForYou={isOwner} onClose={() => setEditing(false)} />}
        {removing && <RemoveItemConfirm itemId={item.id} isForYou={isOwner} onCancel={() => setRemoving(false)} />}

        {/* Only people who had claimed the item still see it after it's removed */}
        {isRemoved && (
          <p className="bg-muted border border-border p-3 text-sm text-foreground">
            {item.is_secret_gift
              ? "The person who suggested this removed it."
              : `${ownerName} removed this from the list.`}{" "}
            It&apos;s up to you whether you still give it.
          </p>
        )}

        {/* Product link */}
        {item.url && (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary-text hover:underline"
          >
            🔗 View product ↗
          </a>
        )}

        {canEdit && !item.is_secret_gift && !editing && (
          <ReceivedToggle
            itemId={item.id}
            received={isReceived}
            isForYou={isOwner}
            occasionPassed={occasionPassed}
          />
        )}

        {isOwner && error && <p role="alert" className="text-xs text-destructive">{error}</p>}

        {/* Claim section — not shown to owner at all */}
        {!isOwner && (
          <div className="pt-2 border-t border-border space-y-2">
            {isReceived && !canEdit && (
              <p className="text-sm text-foreground">✅ {ownerName} has this now.</p>
            )}
            {myClaim && !isRemoved && (
              <ItemChangesNote claimId={myClaim.id} changes={itemChanges(myClaim.seen_item, item)} />
            )}
            {totalClaimed > item.quantity && !isRemoved && !isReceived && (
              <p className="bg-muted border border-border p-3 text-sm text-foreground">
                {ownerName} now wants {item.quantity}, but {totalClaimed} are being given.
              </p>
            )}

            {/* Who claimed */}
            {claims.length > 0 ? (
              <div className="space-y-1">
                {claims.map((c) => (
                  <div key={c.id} className="flex items-start gap-2 text-xs text-muted-foreground">
                    <Avatar name={c.users.name} image={c.users.profile_image} size={16} />
                    <span className="min-w-0 break-words">
                      <strong className="text-foreground">{c.claimed_by_user_id === currentUserId ? "You" : c.users.name}</strong>{" "}
                      {c.is_purchased
                        ? "bought this ✅"
                        : c.claimed_by_user_id === currentUserId ? "are getting this" : "is getting this"}
                      {c.quantity_claimed > 1 && ` × ${c.quantity_claimed}`}
                      {c.notes && c.id !== myClaim?.id && (
                        <span className="block text-foreground">“{c.notes}”</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              !isReceived && <p className="text-xs text-muted-foreground">Still free</p>
            )}

            {myClaim && <ClaimNote claimId={myClaim.id} note={myClaim.notes} ownerName={ownerName} />}

            {/* Availability */}
            {item.quantity > 1 && available >= 0 && !isRemoved && !isReceived && (
              <p className="text-xs text-muted-foreground">{available} of {item.quantity} still available</p>
            )}

            {error && !isReceived && <p role="alert" className="text-xs text-destructive">{error}</p>}

            {/* Free → "I'll get this" → "I bought it" */}
            {myClaim?.is_purchased ? (
              <Button variant="ghost" size="sm" onClick={() => handleSetPurchased(false)} disabled={loading}>
                Undo &quot;bought&quot;
              </Button>
            ) : myClaim ? (
              <div className="flex flex-wrap gap-2">
                {!isReceived && (
                  <Button onClick={() => handleSetPurchased(true)} disabled={loading} className="flex-1">
                    I bought it
                  </Button>
                )}
                <Button variant="ghost" onClick={handleUnclaim} disabled={loading} className="px-3">
                  Changed my mind
                </Button>
              </div>
            ) : available > 0 && !isRemoved && !isReceived ? (
              <div className="flex gap-2">
                {available > 1 && (
                  <div className="flex items-center border border-input">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setClaimQty(qtyToClaim - 1)}
                      disabled={loading || qtyToClaim <= 1}
                      aria-label="Fewer"
                    >
                      <IconMinus />
                    </Button>
                    <span className="px-2 text-sm font-medium text-foreground min-w-6 text-center">{qtyToClaim}</span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setClaimQty(qtyToClaim + 1)}
                      disabled={loading || qtyToClaim >= available}
                      aria-label="More"
                    >
                      <IconPlus />
                    </Button>
                  </div>
                )}
                <Button onClick={handleClaim} disabled={loading} className="flex-1">
                  I&apos;ll get this
                </Button>
              </div>
            ) : (
              !isReceived && <p className="text-xs text-center text-muted-foreground italic">Taken</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
