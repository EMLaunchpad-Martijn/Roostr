import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { ExamPlanner } from "@/components/ExamPlanner";
import { TopBar } from "@/components/TopBar";
import { pruneExamPlan } from "@/lib/exams";
import { can } from "@/lib/permissions";
import { getExamPlan } from "@/lib/server/exams";
import { getSchoolData } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";

export const metadata: Metadata = { title: "Examens · Roostr" };

export default function ExamsPage({ params }: PageProps<"/scholen/[id]/examens">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Exams params={params} />
    </Suspense>
  );
}

async function Exams({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/examens`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = { name: membership.schoolName, ...stored.data };
  const plan = pruneExamPlan(school, await getExamPlan(id));
  const linked = await getTeacherLink(id, session.user.id);
  const myTeacherId = linked && school.teachers.some((t) => t.id === linked) ? linked : null;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="examens" />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0">
        <p className="mb-4 text-sm print:hidden">
          Toetsen en taken tijdens het schooljaar staan in de{" "}
          <Link href={`/scholen/${id}/toetsen`} className="font-medium underline underline-offset-2">
            toetsenkalender
          </Link>
          .
        </p>
        <ExamPlanner
          organizationId={id}
          school={school}
          initial={plan}
          canEdit={can(membership.role, "rooster", "publiceren")}
          myTeacherId={myTeacherId}
        />
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
