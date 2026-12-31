import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { formatPrice } from "@/lib/money";
import type { Item } from "@/lib/types";
import AddItemForm from "@/components/items/AddItemForm";
import UnattachedItemCard from "./UnattachedItemCard";
import { Card, CardContent } from "@/components/ui/card";

type ItemWithList = Item & { wishlists: { id: string; title: string } | null };

export default async function ItemsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Profiles this user manages (e.g. a child without their own account) have their own items
  const { data: managedProfiles } = await supabase
    .from("users")
    .select("id, name")
    .eq("managed_by_user_id", user.id)
    .order("name");

  const people = [{ id: user.id, name: null as string | null }, ...(managedProfiles ?? [])];
  const personIds = people.map((p) => p.id);

  const [{ data: itemRows }, { data: wishlists }] = await Promise.all([
    supabase
      .from("items")
      .select("*, wishlists(id, title)")
      .in("for_user_id", personIds)
      .eq("is_secret_gift", false)
      .is("removed_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("wishlists")
      .select("id, title, user_id")
      .in("user_id", personIds)
      .order("created_at", { ascending: false }),
  ]);

  const items = (itemRows ?? []) as unknown as ItemWithList[];

  return (
    <div className="space-y-12">
      <div>
        <Link href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
          ← Dashboard
        </Link>
        <h1 className="text-2xl font-heading font-bold text-foreground uppercase tracking-wider mt-1">My Items</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Ideas you haven&apos;t put on a list yet, and everything that&apos;s already on one.
        </p>
      </div>

      {people.map((person) => {
        const isForYou = person.id === user.id;
        const theirs = items.filter((i) => i.for_user_id === person.id);
        const unattached = theirs.filter((i) => !i.wishlist_id);
        const attached = theirs.filter((i) => i.wishlist_id);
        const wishlistOptions = (wishlists ?? [])
          .filter((w) => w.user_id === person.id)
          .map((w) => ({ id: w.id, title: w.title }));

        return (
          <div key={person.id} className="space-y-6">
            {/* Only worth a heading when there's more than one person */}
            {people.length > 1 && (
              <h2 className="text-lg font-semibold text-foreground border-b border-border pb-2">
                {person.name ? `${person.name}'s items` : "My items"}
              </h2>
            )}

            <section>
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                Not on a list ({unattached.length})
              </h3>
              {unattached.length > 0 && (
                <div className="grid gap-3 mb-4">
                  {unattached.map((item) => (
                    <UnattachedItemCard key={item.id} item={item} wishlists={wishlistOptions} isForYou={isForYou} />
                  ))}
                </div>
              )}
              <AddItemForm userId={user.id} forUserId={person.id} isSecret={false} wishlists={wishlistOptions} />
            </section>

            {attached.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                  On a wishlist ({attached.length})
                </h3>
                <div className="grid gap-3">
                  {attached.map((item) => (
                    <Card key={item.id} size="sm">
                      <CardContent className="flex items-center justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-foreground truncate">
                            {item.received_at && "✅ "}
                            {item.name}
                          </p>
                          {item.description && (
                            <p className="text-sm text-muted-foreground mt-0.5 truncate">{item.description}</p>
                          )}
                          {item.price != null && (
                            <p className="text-xs text-muted-foreground mt-0.5">{formatPrice(item.price, item.currency)}</p>
                          )}
                        </div>
                        {item.wishlists && (
                          <Link
                            href={`/wishlists/${item.wishlists.id}`}
                            className="text-xs text-primary-text hover:underline shrink-0"
                          >
                            {item.wishlists.title} →
                          </Link>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            )}
          </div>
        );
      })}
    </div>
  );
}
