import { itemChanges } from "@/lib/item-changes";
import type { ItemSnapshot } from "@/lib/types";
import { emailHtml, escapeHtml } from "./layout";

type Gift = { item: string; person: string };

type GiftUpdate = Gift & { bought: boolean } & (
    | { type: "removed"; list_deleted: boolean; back_on_list: boolean }
    | { type: "received" }
    | { type: "changed"; seen: ItemSnapshot; now: ItemSnapshot }
  );

type OwnerReminder = { wishlist_id: string; title: string; closes_on: string; person: string | null };

/** One email as take_due_emails() hands it out */
export type DueEmail = {
  id: string;
  to: string;
  topic: "changes" | "reminders";
  unsubscribe_token: string;
} & (
  | { kind: "gift_updates"; data: { updates: GiftUpdate[] } }
  | {
      kind: "access_lost";
      data: {
        reason: "removed_from_group" | "group_deleted" | "list_unshared";
        place: string;
        freed: Gift[];
        kept: Gift[];
      };
    }
  | { kind: "to_buy"; data: { gifts: (Gift & { date: string })[] } }
  | { kind: "what_did_you_get"; data: OwnerReminder }
  | { kind: "closing_soon"; data: OwnerReminder }
);

/** The body as simple blocks, so the HTML and plain text versions can't drift apart */
type Block = { title?: string; text?: string; list?: string[] };

interface Content {
  subject: string;
  heading: string;
  blocks: Block[];
  button: { label: string; path: string };
}

const MY_GIFTS = { label: "Open My Gifts", path: "/gifts" };

// Subjects never name a gift or a person: people see each other's phones.
const GIFT_SUBJECT = "An update on a gift you're giving";

const longDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const giftLine = (gift: Gift) => `${gift.item} for ${gift.person}`;

function giftUpdateBlock(update: GiftUpdate): Block {
  const title = giftLine(update);
  switch (update.type) {
    case "received":
      return { title, text: `${update.person} has this now, so you don't need to get it.` };
    case "changed":
      return {
        title,
        text: `${update.person} changed this${update.bought ? " after you bought it" : ""}:`,
        list: itemChanges(update.seen, update.now).map((c) => `${c.label}: ${c.from} → ${c.to}`),
      };
    case "removed": {
      const what = update.list_deleted ? "deleted the list this was on" : "removed this from the list";
      const next = update.bought
        ? "You've already bought it, so it's up to you whether you still give it."
        : "You haven't bought it yet, so you probably don't need to.";
      const again = update.back_on_list
        ? " There's an item with the same name on the list again, so have a look first."
        : "";
      return { title, text: `${update.person} ${what}. ${next}${again}` };
    }
  }
}

function content(email: DueEmail): Content {
  switch (email.kind) {
    case "gift_updates":
      return {
        subject: GIFT_SUBJECT,
        heading: email.data.updates.length === 1 ? GIFT_SUBJECT : "Updates on gifts you're giving",
        blocks: email.data.updates.map(giftUpdateBlock),
        button: MY_GIFTS,
      };

    case "access_lost": {
      const { reason, place, freed, kept } = email.data;
      // Unsharing and deleting a group can both report the same gift
      const lines = (gifts: Gift[]) => [...new Set(gifts.map(giftLine))];
      const blocks: Block[] = [];
      if (reason !== "list_unshared") blocks.push({ text: "You can't see its members' wishlists any more." });
      if (freed.length > 0) blocks.push({ title: "You don't need to get these any more", list: lines(freed) });
      if (kept.length > 0) {
        blocks.push({
          title: "You already bought these",
          text: "They're still in My Gifts, and it's up to you whether you give them.",
          list: lines(kept),
        });
      }
      return {
        subject: reason === "list_unshared" ? GIFT_SUBJECT : "A change to your groups on Wishlist",
        heading: {
          removed_from_group: `You're no longer in ${place}`,
          group_deleted: `${place} was deleted`,
          list_unshared: `You can no longer see ${place}`,
        }[reason],
        blocks,
        button: freed.length + kept.length > 0 ? MY_GIFTS : { label: "Open Wishlist", path: "/dashboard" },
      };
    }

    case "to_buy":
      return {
        subject: "You still have a gift to buy",
        heading: "7 days to go",
        blocks: [
          {
            text: "You said you'd get these, and haven't marked them as bought yet:",
            list: email.data.gifts.map((g) => `${giftLine(g)} (${longDate(g.date)})`),
          },
          { text: "Already have them? Press \"I bought it\" in My Gifts." },
        ],
        button: MY_GIFTS,
      };

    case "what_did_you_get":
    case "closing_soon": {
      const { title, closes_on, person, wishlist_id } = email.data;
      const soon = email.kind === "closing_soon";
      return {
        subject: soon ? "A wishlist closes in 7 days" : "What did you get?",
        heading: soon ? `"${title}" closes in 7 days` : person ? `What did ${person} get?` : "What did you get?",
        blocks: [
          {
            text:
              `Tick off what arrived on "${title}". The list closes on ${longDate(closes_on)}, and whatever isn't ` +
              `ticked off moves to ${person ? `${person}'s items` : "My Items"}.`,
          },
        ],
        button: { label: "Open the list", path: `/wishlists/${wishlist_id}` },
      };
    }
  }
}

function blockHtml({ title, text, list }: Block): string {
  return [
    title && `<p style="margin:20px 0 4px;font-weight:600;color:#111827">${escapeHtml(title)}</p>`,
    text && `<p style="margin:0 0 8px">${escapeHtml(text)}</p>`,
    list?.length && `<ul style="margin:0 0 8px;padding-left:20px">${list.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`,
  ]
    .filter(Boolean)
    .join("\n  ");
}

const blockText = ({ title, text, list }: Block) =>
  [title, text, ...(list ?? []).map((l) => `- ${l}`)].filter(Boolean).join("\n");

export function renderNotification(email: DueEmail, siteUrl: string) {
  const { subject, heading, blocks, button } = content(email);
  const query = `token=${email.unsubscribe_token}&topic=${email.topic}`;
  const footer = {
    text: email.topic === "changes" ? "You get emails about changes to your gifts and groups." : "You get reminder emails.",
    label: "Stop these emails",
    url: `${siteUrl}/unsubscribe?${query}`,
  };

  return {
    subject,
    html: emailHtml({
      heading,
      bodyHtml: blocks.map(blockHtml).join("\n  "),
      button: { label: button.label, url: siteUrl + button.path },
      footer,
    }),
    text: [
      heading,
      ...blocks.map(blockText),
      `${button.label}: ${siteUrl}${button.path}`,
      `${footer.text} ${footer.label}: ${footer.url}`,
    ].join("\n\n"),
    // Adds the email app's own unsubscribe button
    headers: {
      "List-Unsubscribe": `<${siteUrl}/api/unsubscribe?${query}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
