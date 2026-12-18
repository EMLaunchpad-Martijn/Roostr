import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { FullLogo } from "@/components/Brand";
import { enabledSocialProviders } from "@/lib/auth";
import { mailEnabled } from "@/lib/server/mail";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Aanmelden · Roostr" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main id="inhoud" className="flex flex-1 items-center justify-center bg-paper px-6 py-16">
      <div className="w-full max-w-sm">
        <FullLogo className="mb-10 w-48" />
        <Suspense fallback={null}>
          <Login searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Login({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  // Welke aanmeldmanieren er zijn, hangt af van de instellingen van de draaiende
  // server, niet van het moment waarop de app gebouwd is.
  await connection();
  return <LoginForm searchParams={searchParams} providers={enabledSocialProviders} mailEnabled={mailEnabled()} />;
}
