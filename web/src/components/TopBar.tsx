import { HeaderLogo } from "./Brand";
import Link from "next/link";
import { visiblePages } from "@/lib/quick-nav";
import { getHiddenPages } from "@/lib/server/school-pages";
import { NotificationBell } from "./NotificationBell";
import { QuickNav } from "./QuickNav";
import { SignOutForm } from "./SignOutForm";

type Props = {
  userName?: string;
  school?: { id: string; name: string };
  active?: "rooster" | "mijn-dag" | "waar" | "dagplanning" | "vervangingen" | "toezichten" | "begeleiding" | "stages" | "lokalen" | "klassenraden" | "overleg" | "oudercontact" | "examens" | "kalender" | "lessen" | "team" | "account" | "hulp" | "meldingen";
  children?: React.ReactNode;
};

export async function TopBar({ userName, school, active, children }: Props) {
  // Wat de school niet in de bovenbalk wil (bij Team); de pagina waar je bent, blijft altijd staan.
  const pages = school ? visiblePages(await getHiddenPages(school.id), active) : [];
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-rule bg-paper px-6 py-3 print:hidden">
      {/* Voor wie met het toetsenbord werkt: meteen voorbij de navigatie naar de inhoud van de pagina. */}
      <a
        href="#inhoud"
        className="sr-only rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-paper focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50"
      >
        Naar de inhoud
      </a>
      <Link href={userName ? "/scholen" : "/"} className="flex items-center gap-2.5" aria-label="Roostr, naar je scholen">
        <HeaderLogo />
      </Link>
      {school && (
        <>
          <span className="text-sm font-medium">{school.name}</span>
          <nav className="order-last -mx-2 flex basis-full gap-0.5 overflow-x-auto whitespace-nowrap text-sm" aria-label="School">
            {pages.map((p) => (
              <NavLink key={p.key} href={`/scholen/${school.id}${p.path}`} current={active === p.key}>
                {p.label}
              </NavLink>
            ))}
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
        {school && userName && <QuickNav schoolId={school.id} />}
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
          <SignOutForm className="flex items-center gap-3 text-sm">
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
          </SignOutForm>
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
