import { formatPrice } from "@/lib/money";
import type { ItemSnapshot } from "@/lib/types";

export interface ItemChange {
  label: string;
  from: string;
  to: string;
}

const text = (value: string | null | undefined) => value?.trim() || "—";

/** What the owner changed since the giver last saw the item. */
export function itemChanges(seen: ItemSnapshot | null, item: ItemSnapshot): ItemChange[] {
  if (!seen) return [];
  const fields: ItemChange[] = [
    { label: "Name", from: text(seen.name), to: text(item.name) },
    { label: "Description", from: text(seen.description), to: text(item.description) },
    { label: "Price", from: formatPrice(seen.price, seen.currency), to: formatPrice(item.price, item.currency) },
    { label: "Link", from: text(seen.url), to: text(item.url) },
    { label: "Quantity", from: String(seen.quantity), to: String(item.quantity) },
  ];
  return fields.filter((f) => f.from !== f.to);
}
