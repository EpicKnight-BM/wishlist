import type { ItemSnapshot } from "@/lib/types";

export interface ItemChange {
  label: string;
  from: string;
  to: string;
}

const text = (value: string | null | undefined) => value?.trim() || "—";
const money = (value: number | null | undefined) => (value == null ? "—" : `$${Number(value).toFixed(2)}`);

/** What the owner changed since the giver last saw the item. */
export function itemChanges(seen: ItemSnapshot | null, item: ItemSnapshot): ItemChange[] {
  if (!seen) return [];
  const fields: ItemChange[] = [
    { label: "Name", from: text(seen.name), to: text(item.name) },
    { label: "Description", from: text(seen.description), to: text(item.description) },
    { label: "Price", from: money(seen.price), to: money(item.price) },
    { label: "Link", from: text(seen.url), to: text(item.url) },
    { label: "Quantity", from: String(seen.quantity), to: String(item.quantity) },
  ];
  return fields.filter((f) => f.from !== f.to);
}
