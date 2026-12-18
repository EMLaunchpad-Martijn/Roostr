import { HeaderLogo } from "./Brand";
import Link from "next/link";
import { signOut } from "@/app/scholen/actions";
import { NotificationBell } from "./NotificationBell";

type Props = {
  userName?: string;
  school?: { id: string; name: string };
  active?: "rooster" | "mijn-dag" | "waar" | "dagplanning" | "vervangingen" | "toezichten" | "begeleiding" | "lokalen" | "klassenraden" | "overleg" | "oudercontact" | "examens" | "kalender" | "lessen" | "team" | "account" | "hulp" | "meldingen";
  children?: React.ReactNode;
};

export function TopBar({ userName, school, active, children }: Props) {
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-rule bg-paper px-6 py-3 print:hidden">
      <Link href={userName ? "/scholen" : "/"} className="flex items-center gap-2.5" aria-label="Roostr, naar je scholen">
        <HeaderLogo />
      </Link>
      {school && (
        <>
          <span className="text-sm font-medium">{school.name}</span>
          <nav className="order-last -mx-2 flex basis-full gap-0.5 overflow-x-auto whitespace-nowrap text-sm" aria-label="School">
            <NavLink href={`/scholen/${school.id}`} current={active === "rooster"}>
              Rooster
            </NavLink>
            <NavLink href={`/scholen/${school.id}/mijn-dag`} current={active === "mijn-dag"}>
              Mijn dag
            </NavLink>
            <NavLink href={`/scholen/${school.id}/waar`} current={active === "waar"}>
              Waar is wie?
            </NavLink>
            <NavLink href={`/scholen/${school.id}/dagplanning`} current={active === "dagplanning"}>
              Dagplanning
            </NavLink>
            <NavLink href={`/scholen/${school.id}/vervangingen`} current={active === "vervangingen"}>
              Vervangingen
            </NavLink>
            <NavLink href={`/scholen/${school.id}/toezichten`} current={active === "toezichten"}>
              Toezichten
            </NavLink>
            <NavLink href={`/scholen/${school.id}/begeleiding`} current={active === "begeleiding"}>
              Begeleiding
            </NavLink>
            <NavLink href={`/scholen/${school.id}/lokalen`} current={active === "lokalen"}>
              Lokalen
            </NavLink>
            <NavLink href={`/scholen/${school.id}/klassenraden`} current={active === "klassenraden"}>
              Klassenraden
            </NavLink>
            <NavLink href={`/scholen/${school.id}/overleg`} current={active === "overleg"}>
              Overleg
            </NavLink>
            <NavLink href={`/scholen/${school.id}/oudercontact`} current={active === "oudercontact"}>
              Oudercontact
            </NavLink>
            <NavLink href={`/scholen/${school.id}/examens`} current={active === "examens"}>
              Examens
            </NavLink>
            <NavLink href={`/scholen/${school.id}/kalender`} current={active === "kalender"}>
              Jaarkalender
            </NavLink>
            <NavLink href={`/scholen/${school.id}/lessen`} current={active === "lessen"}>
              Lessen tellen
            </NavLink>
          </nav>
        </>
      )}
      {userName && !school && active === "account" && (
        <nav className="flex gap-1 text-sm" aria-label="Roostr">
          <NavLink href="/scholen" current={false}>
            Mijn scholen
          </NavLink>
        </nav>
      )}
      <div className="ml-auto flex items-center gap-4">
        {children}
        {school && userName && <NotificationBell schoolId={school.id} current={active === "meldingen"} />}
        {school && (
          <NavLink href={`/scholen/${school.id}/team`} current={active === "team"}>
            Team
          </NavLink>
        )}
        <NavLink href={school ? `/hulp?school=${encodeURIComponent(school.id)}` : "/hulp"} current={active === "hulp"}>
          Hulp
        </NavLink>
        {userName && (
          <form action={signOut} className="flex items-center gap-3 text-sm">
            <Link
              href="/account"
              aria-current={active === "account" ? "page" : undefined}
              title="Mijn account"
              className="text-ink-soft underline-offset-2 hover:text-ink hover:underline aria-[current=page]:text-ink"
            >
              {userName}
            </Link>
            <button type="submit" className="font-medium underline underline-offset-2">
              Afmelden
            </button>
          </form>
        )}
      </div>
    </header>
  );
}

function NavLink({ href, current, children }: { href: string; current: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`rounded-md px-1 py-1.5 text-sm font-medium whitespace-nowrap 2xl:px-3 ${current ? "bg-mist" : "text-ink-soft hover:text-ink"}`}
    >
      {children}
    </Link>
  );
}
