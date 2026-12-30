import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import type { GiftNotice, MyGift } from "@/lib/types";
import Avatar from "@/components/Avatar";
import GiftCard from "@/components/gifts/GiftCard";
import GiftNotices from "@/components/gifts/GiftNotices";

/** One entry per person, whoever's occasion comes first at the top. Past or missing dates go last. */
function byPerson(gifts: MyGift[]) {
  const today = new Date().toISOString().slice(0, 10);
  const people = new Map<string, { id: string; name: string; image: string | null; next: string | null; gifts: MyGift[] }>();
  for (const gift of gifts) {
    const person = people.get(gift.person_id) ?? {
      id: gift.person_id,
      name: gift.person_name,
      image: gift.person_image,
      next: null,
      gifts: [],
    };
    person.gifts.push(gift);
    if (gift.occasion_date && gift.occasion_date >= today && (!person.next || gift.occasion_date < person.next)) {
      person.next = gift.occasion_date;
    }
    people.set(gift.person_id, person);
  }
  return [...people.values()].sort(
    (a, b) => (a.next ?? "9999").localeCompare(b.next ?? "9999") || a.name.localeCompare(b.name)
  );
}

function Section({ title, gifts }: { title: string; gifts: MyGift[] }) {
  if (gifts.length === 0) return null;
  return (
    <section className="space-y-5">
      <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
        {title} ({gifts.length})
      </h2>
      {byPerson(gifts).map((person) => (
        <div key={person.id} className="space-y-3">
          <div className="flex items-center gap-2">
            <Avatar name={person.name} image={person.image} size={24} />
            <p className="font-semibold text-foreground">{person.name}</p>
            {person.next && (
              <p className="text-xs text-muted-foreground">{new Date(person.next).toLocaleDateString()}</p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {person.gifts.map((gift) => (
              <GiftCard key={gift.claim_id} gift={gift} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

export default async function GiftsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: giftRows }, { data: notices }] = await Promise.all([
    supabase.rpc("my_gifts"),
    supabase.from("gift_notices").select("*").order("created_at", { ascending: false }),
  ]);

  const gifts = ((giftRows ?? []) as MyGift[]).sort((a, b) => a.name.localeCompare(b.name));
  // Received or removed before it was bought: nothing to buy any more
  const done = gifts.filter((g) => g.received_at || (g.removed_at && !g.is_purchased));
  const toBuy = gifts.filter((g) => !done.includes(g) && !g.is_purchased);
  const bought = gifts.filter((g) => !done.includes(g) && g.is_purchased);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-heading font-bold text-foreground uppercase tracking-wider">My Gifts</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Everything you&apos;re giving, in one place.</p>
      </div>

      <GiftNotices notices={(notices ?? []) as GiftNotice[]} />

      {gifts.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <div className="text-5xl mb-4">🎁</div>
          <p className="text-lg font-medium">Nothing yet</p>
          <p className="text-sm mt-1">
            Open <Link href="/dashboard" className="text-primary-text hover:underline">someone&apos;s wishlist</Link> and
            press &quot;I&apos;ll get this&quot;.
          </p>
        </div>
      ) : (
        <>
          <Section title="To buy" gifts={toBuy} />
          <Section title="Bought" gifts={bought} />
          <Section title="Done" gifts={done} />
        </>
      )}
    </div>
  );
}
