import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { enabledSocialProviders } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Aanmelden · Roostr" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-paper px-6 py-16">
      <div className="w-full max-w-sm">
        <Image src="/roostr-logo.png" alt="Roostr" width={240} height={161} priority className="mb-10 h-auto w-36" />
        <Suspense fallback={null}>
          <LoginForm searchParams={searchParams} providers={enabledSocialProviders} />
        </Suspense>
      </div>
    </main>
  );
}
