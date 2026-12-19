import type { Metadata } from "next";
import { Suspense } from "react";
import { FullLogo } from "@/components/Brand";
import { ResetForm } from "./ResetForm";

export const metadata: Metadata = { title: "Nieuw wachtwoord · Roostr" };

export default function ResetPasswordPage({ searchParams }: PageProps<"/wachtwoord-herstellen">) {
  return (
    <main id="inhoud" className="flex flex-1 items-center justify-center bg-paper px-6 py-16">
      <div className="w-full max-w-sm">
        <FullLogo className="mb-10 w-48" />
        <Suspense fallback={null}>
          <ResetForm searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
