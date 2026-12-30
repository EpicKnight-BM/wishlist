import Link from "next/link";
import UnsubscribeForm from "./UnsubscribeForm";

interface Props {
  searchParams: Promise<{ token?: string; topic?: string }>;
}

/** Works without signing in. Asks first, because some email apps open every link by themselves. */
export default async function UnsubscribePage({ searchParams }: Props) {
  const { token, topic } = await searchParams;
  const valid = token && (topic === "changes" || topic === "reminders");

  return (
    <main className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="max-w-sm w-full text-center space-y-4 text-foreground">
        <div className="text-5xl">✉️</div>
        {valid ? (
          <UnsubscribeForm token={token} topic={topic} />
        ) : (
          <p>This link isn&apos;t complete. You can also change your emails in Settings.</p>
        )}
        <p className="text-sm">
          <Link href="/settings" className="text-primary-text hover:underline">All email settings</Link>
        </p>
      </div>
    </main>
  );
}
