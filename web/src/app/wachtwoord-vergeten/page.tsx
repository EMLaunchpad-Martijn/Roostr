import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { FullLogo } from "@/components/Brand";
import { mailEnabled } from "@/lib/server/mail";
import { ForgotForm } from "./ForgotForm";

export const metadata: Metadata = { title: "Wachtwoord vergeten · Roostr" };

export default function ForgotPasswordPage() {
  return (
    <main id="inhoud" className="flex flex-1 items-center justify-center bg-paper px-6 py-16">
      <div className="w-full max-w-sm">
        <FullLogo className="mb-10 w-48" />
        <Suspense fallback={null}>
          <Forgot />
        </Suspense>
        <Link href="/login" className="mt-8 inline-block text-sm font-medium underline underline-offset-2">
          Terug naar aanmelden
        </Link>
      </div>
    </main>
  );
}

async function Forgot() {
  // Of er een mailserver is, hangt af van de draaiende server, niet van de build.
  await connection();
  if (mailEnabled()) return <ForgotForm />;
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Wachtwoord vergeten</h1>
      <p className="mt-4 leading-relaxed text-ink-soft">
        Deze Roostr kan nog geen e-mails versturen. Vraag de beheerder van je school om hulp.
      </p>
    </>
  );
}
