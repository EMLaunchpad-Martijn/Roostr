import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HeaderLogo, SchoolLogo } from "@/components/Brand";
import { isScreenToken } from "@/lib/screen";
import { getSchoolLogo } from "@/lib/server/logo";
import { latestWishRequest } from "@/lib/server/teachers";
import { findWishLink } from "@/lib/server/wish-links";
import { dayOf, wishPeriodForTeacher, wishPeriodRefusal } from "@/lib/wish-period";
import { LinkWishes } from "./LinkWishes";

export const metadata: Metadata = {
  title: "Wensen doorgeven · Roostr",
  // Een geheime link: niet in zoekmachines en geen voorbeeld bij het delen.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function WishLinkPage({ params }: PageProps<"/wensen/[token]">) {
  return (
    <Suspense fallback={null}>
      <WishLink params={params} />
    </Suspense>
  );
}

async function WishLink({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isScreenToken(token)) notFound();
  const link = await findWishLink(token);
  const teacher = link?.data.teachers.find((t) => t.id === link.teacherId);
  if (!link || !teacher) notFound();
  const logo = await getSchoolLogo(link.organizationId);
  const request = await latestWishRequest(link.organizationId, teacher.id);
  const period = link.wishFrom && link.wishUntil ? { from: link.wishFrom, until: link.wishUntil } : null;
  const today = dayOf(new Date());

  return (
    <main id="inhoud" className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-4">
        <SchoolLogo src={logo} schoolName={link.schoolName} className="h-12 max-w-48" />
        <p className="text-lg font-medium">{link.schoolName}</p>
      </header>
      <section className="flex flex-col gap-4 rounded-xl bg-paper p-4 text-ink sm:p-6">
        <h1 className="text-2xl font-semibold">Wensen van {teacher.name || "deze leerkracht"}</h1>
        <LinkWishes
          token={token}
          grid={link.data.grid}
          teacher={{ ...teacher }}
          request={
            request
              ? { unavailable: request.unavailable, wishes: request.wishes, note: request.note, status: request.status, createdAt: request.createdAt.toISOString() }
              : null
          }
          period={wishPeriodForTeacher(period, today)}
          closed={wishPeriodRefusal(period, today) !== null}
        />
      </section>
      <footer className="mt-auto flex flex-wrap items-center justify-between gap-4 text-sm text-ink-soft">
        <p className="max-w-prose">
          Deze link is alleen voor jou: wie hem heeft, kan jouw wensen doorgeven. De roostermaker kan hem intrekken.
        </p>
        <HeaderLogo />
      </footer>
    </main>
  );
}
