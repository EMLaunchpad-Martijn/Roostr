import type { Metadata } from "next";
import { FullLogo } from "@/components/Brand";
import { Suspense } from "react";
import { enabledSocialProviders } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Aanmelden · Roostr" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-paper px-6 py-16">
      <div className="w-full max-w-sm">
        <FullLogo className="mb-10 w-48" />
        <Suspense fallback={null}>
          <LoginForm searchParams={searchParams} providers={enabledSocialProviders} />
        </Suspense>
      </div>
    </main>
  );
}
