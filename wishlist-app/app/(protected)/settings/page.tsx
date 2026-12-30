import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import EmailSettings from "./EmailSettings";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // No row yet means everything is on
  const { data: preferences } = await supabase
    .from("email_preferences")
    .select("changes, reminders")
    .eq("user_id", user.id)
    .maybeSingle();

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-heading font-bold text-foreground uppercase tracking-wider">Settings</h1>
      <section>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-1">Emails</h2>
        <p className="text-sm text-muted-foreground mb-4">Sent to {user.email}</p>
        <EmailSettings changes={preferences?.changes ?? true} reminders={preferences?.reminders ?? true} />
      </section>
    </div>
  );
}
