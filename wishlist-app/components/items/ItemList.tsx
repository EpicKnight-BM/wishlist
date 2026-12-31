"use client";

import { useState } from "react";
import type { Claim, Item, User } from "@/lib/types";
import { roughValue } from "@/lib/money";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import ItemCard from "./ItemCard";

const SORTS = {
  wanted: "Most wanted first",
  cheap: "Cheapest first",
  expensive: "Most expensive first",
  newest: "Newest first",
};
type Sort = keyof typeof SORTS;

interface Props {
  /** In the order they were added */
  items: Item[];
  claimsByItem: Record<string, (Claim & { users: User })[]>;
  currentUserId: string;
  isOwner: boolean;
  ownerName: string;
  canManageList: boolean;
  occasionPassed: boolean;
}

function sorted(items: Item[], sort: Sort): Item[] {
  if (sort === "newest") return [...items].reverse();
  if (sort === "wanted") return [...items].sort((a, b) => Number(b.most_wanted) - Number(a.most_wanted));
  const direction = sort === "cheap" ? 1 : -1;
  return [...items].sort((a, b) => {
    // Without a price there's nothing to compare, so those always go last
    if (a.price == null || b.price == null) return Number(a.price == null) - Number(b.price == null);
    return direction * (roughValue(a.price, a.currency) - roughValue(b.price, b.currency));
  });
}

/** A wishlist's items, with sorting for everyone and "Still free" for givers. */
export default function ItemList({ items, claimsByItem, ...card }: Props) {
  const [sort, setSort] = useState<Sort>("wanted");
  // The items that were free when the filter was switched on. They stay when you claim
  // one, so it doesn't disappear under your finger before you can add a note.
  const [freeIds, setFreeIds] = useState<string[] | null>(null);

  const isFree = (item: Item) =>
    !item.received_at &&
    (claimsByItem[item.id] ?? []).reduce((sum, c) => sum + c.quantity_claimed, 0) < item.quantity;

  const shown = sorted(items, sort).filter((i) => !freeIds || freeIds.includes(i.id) || isFree(i));

  return (
    <div className="space-y-3">
      {items.length > 1 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {!card.isOwner && (
            <Button
              variant={freeIds ? "default" : "outline"}
              size="sm"
              aria-pressed={freeIds !== null}
              onClick={() => setFreeIds(freeIds ? null : items.filter(isFree).map((i) => i.id))}
            >
              Still free
            </Button>
          )}
          <Select items={SORTS} value={sort} onValueChange={(v) => v && setSort(v as Sort)}>
            <SelectTrigger size="sm" aria-label="Sort items">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="w-auto min-w-(--anchor-width)">
              {Object.entries(SORTS).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">Everything here is taken.</p>
      ) : (
        <div className="grid gap-3">
          {shown.map((item) => (
            <ItemCard key={item.id} item={item} claims={claimsByItem[item.id] ?? []} {...card} />
          ))}
        </div>
      )}
    </div>
  );
}
