import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";
import { accountExit } from "@/lib/account";
import { hasPassword, listExitMemberships } from "@/lib/server/account";
import { requireSession } from "@/lib/server/session";
import { DeleteAccountForm, NameForm, PasswordForm } from "./AccountForms";
import { TwoFactorForm } from "./TwoFactorForm";

export const metadata: Metadata = { title: "Mijn account · Roostr" };

export default function AccountPage() {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Account />
    </Suspense>
  );
}

async function Account() {
  const session = await requireSession("/account");
  const [withPassword, memberships] = await Promise.all([hasPassword(session.user.id), listExitMemberships(session.user.id)]);
  const card = "mt-6 rounded-xl bg-paper p-6";

  return (
    <>
      <TopBar userName={session.user.name} active="account" />
      <main id="inhoud" className="mx-auto w-full max-w-3xl p-6">
        <h1 className="text-3xl font-semibold tracking-tight">Mijn account</h1>
        <p className="mt-2 max-w-prose text-ink-soft">
          Je naam staat bij de roosters die je bewaart en bij je opmerkingen. Wat Roostr over je bewaart, lees je bij{" "}
          <Link href="/privacy" className="underline underline-offset-2">
            Privacy en gegevens
          </Link>
          .
        </p>

        <section className={card} aria-labelledby="name-title">
          <h2 id="name-title" className="text-lg font-semibold">
            Je gegevens
          </h2>
          <NameForm name={session.user.name} email={session.user.email} />
        </section>

        <section className={card} aria-labelledby="password-title">
          <h2 id="password-title" className="text-lg font-semibold">
            Wachtwoord
          </h2>
          {withPassword ? (
            <PasswordForm />
          ) : (
            <p className="mt-3 max-w-prose text-sm text-ink-soft">
              Je meldt je aan via Microsoft of Google. Je wachtwoord beheer je daar.
            </p>
          )}
        </section>

        <section className={card} aria-labelledby="two-factor-title">
          <h2 id="two-factor-title" className="text-lg font-semibold">
            Tweestapsverificatie
          </h2>
          {withPassword ? (
            <TwoFactorForm enabled={session.user.twoFactorEnabled === true} email={session.user.email} />
          ) : (
            <p className="mt-3 max-w-prose text-sm text-ink-soft">
              Je meldt je aan via Microsoft of Google. Zet tweestapsverificatie daar aan.
            </p>
          )}
        </section>

        <section className={card} aria-labelledby="delete-title">
          <h2 id="delete-title" className="text-lg font-semibold">
            Account verwijderen
          </h2>
          <DeleteAccountForm exit={accountExit(memberships)} withPassword={withPassword} />
        </section>
      </main>
      <PoweredBy />
    </>
  );
}
