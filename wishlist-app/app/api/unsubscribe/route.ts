import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** For the unsubscribe button in email apps, which posts here without opening a page. */
export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token") ?? "";
  const topic = searchParams.get("topic") ?? "";
  if (!UUID.test(token)) return NextResponse.json({ error: "Invalid link" }, { status: 400 });

  const { data, error } = await createAdminClient().rpc("unsubscribe_from_emails", { p_token: token, p_topic: topic });
  if (error) return NextResponse.json({ error: "Please try again" }, { status: 500 });
  return NextResponse.json({ ok: data }, { status: data ? 200 : 400 });
}
