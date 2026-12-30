import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { renderNotification, type DueEmail } from "@/lib/email/notifications";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

const BATCH = 20;
/** Resend limits how many requests it takes per second */
const PAUSE_MS = 600;

const hash = (value: string) => createHash("sha256").update(value).digest();

/**
 * Sends whatever notification emails are due. The database calls this once a
 * minute while there's something to send (wake_email_sender in migration 012).
 */
export async function POST(request: Request) {
  const secret = process.env.EMAIL_SENDER_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  if (!apiKey || !siteUrl) {
    return NextResponse.json({ error: "RESEND_API_KEY or NEXT_PUBLIC_SITE_URL is missing" }, { status: 500 });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("take_due_emails", { p_limit: BATCH });
  if (error) {
    console.error("Couldn't fetch due emails:", error.message);
    return NextResponse.json({ error: "Couldn't fetch due emails" }, { status: 500 });
  }

  const resend = new Resend(apiKey);
  const from = process.env.RESEND_FROM_EMAIL || "Wishlist <onboarding@resend.dev>";
  let sent = 0;
  let failed = 0;

  for (const [index, email] of (data as unknown as DueEmail[]).entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    // One bad email shouldn't hold up the rest. It's handed out again later,
    // and the key makes Resend drop it if it did go out after all.
    try {
      const { error: sendError } = await resend.emails.send(
        { from, to: email.to, ...renderNotification(email, siteUrl) },
        { idempotencyKey: email.id }
      );
      if (sendError) throw new Error(sendError.message);
      await supabase.rpc("mark_email_sent", { p_id: email.id });
      sent++;
    } catch (err) {
      failed++;
      console.error(`Couldn't send email ${email.id}:`, err instanceof Error ? err.message : err);
    }
  }

  return NextResponse.json({ sent, failed });
}
