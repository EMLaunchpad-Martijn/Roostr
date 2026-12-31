import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { MarkNotificationsRead } from "@/components/MarkNotificationsRead";
import { PushPreferences } from "@/components/PushPreferences";
import { PushSetting } from "@/components/PushSetting";
import { TopBar } from "@/components/TopBar";
import { ago, notificationLabels, type NotificationKind } from "@/lib/notifications";
import { listNotifications } from "@/lib/server/notifications";
import { getNotificationPreference } from "@/lib/server/push";
import { getMembership, requireSession } from "@/lib/server/session";

export const metadata: Metadata = { title: "Meldingen · Roostr" };

export default function NotificationsPage({ params }: PageProps<"/scholen/[id]/meldingen">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Notifications params={params} />
    </Suspense>
  );
}

async function Notifications({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/meldingen`);
  const membership = await getMembership(id, session.user.id);
  if (!membership) notFound();
  const [list, preference] = await Promise.all([listNotifications(id, session.user.id), getNotificationPreference(id, session.user.id)]);
  const now = new Date();
  const unread = list.filter((n) => !n.readAt).length;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="meldingen" />
      <main id="inhoud" className="mx-auto w-full max-w-3xl p-6">
        <h1 className="text-3xl font-semibold tracking-tight">Meldingen</h1>
        <p className="mt-2 max-w-prose text-ink-soft">
          Wat er voor jou veranderde in {membership.schoolName}: een vervanging, een beslissing over je wensen, een nieuw rooster.
          Ook als de school geen mail verstuurt. Roostr bewaart meldingen 60 dagen.
        </p>
        <PushSetting organizationId={id} />
        <PushPreferences organizationId={id} initial={preference} />
        {unread > 0 && <MarkNotificationsRead organizationId={id} />}
        {list.length === 0 ? (
          <p className="mt-6 rounded-xl bg-paper p-5 text-ink-soft" data-notifications-empty>
            Je hebt nog geen meldingen.
          </p>
        ) : (
          <ul className="mt-6 flex flex-col gap-2" data-notification-list>
            {list.map((n) => (
              <li key={n.id}>
                <Link
                  href={n.href}
                  className={`flex flex-col gap-1 rounded-xl bg-paper px-5 py-4 hover:shadow-[0_0_0_2px_var(--color-rule)] ${n.readAt ? "" : "shadow-[inset_4px_0_0_var(--color-marker)]"}`}
                  data-notification={n.kind}
                  data-unread={n.readAt ? undefined : ""}
                >
                  <span className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm text-ink-soft">
                    <span className="font-medium text-ink">
                      {notificationLabels[n.kind as NotificationKind] ?? n.kind}
                      {!n.readAt && <span className="sr-only"> (nieuw)</span>}
                    </span>
                    <time dateTime={n.createdAt.toISOString()}>{ago(n.createdAt, now)}</time>
                  </span>
                  <span>{n.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
      <PoweredBy />
    </>
  );
}
