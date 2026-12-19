import Image from "next/image";
import Link from "next/link";

/** Het compacte logo voor de bovenbalk: beeldmerk met woordmerk. */
export function HeaderLogo() {
  return (
    <>
      <Image src="/roostr-mark.png" alt="" width={35} height={30} className="h-7 w-auto" />
      <Image src="/roostr-wordmark.png" alt="Roostr" width={90} height={20} className="h-5 w-auto" />
    </>
  );
}

/** Het volledige logo met "powered by EM Launchpad", voor de startpagina's. */
export function FullLogo({ className = "" }: { className?: string }) {
  return (
    <Image
      src="/roostr-logo.png"
      alt="Roostr, powered by EM Launchpad"
      width={268}
      height={200}
      priority
      className={`h-auto ${className}`}
    />
  );
}

/** Het liggende logo met "powered by EM Launchpad", voor afdrukken en documenten. */
export function WideLogo({ className = "", eager = false }: { className?: string; eager?: boolean }) {
  return (
    <Image
      src="/roostr-logo-liggend.png"
      alt="Roostr, powered by EM Launchpad"
      width={1027}
      height={300}
      // Op een afdrukblad moet het logo er staan vóór het afdrukvenster opent.
      loading={eager ? "eager" : "lazy"}
      className={`w-auto ${className}`}
    />
  );
}

/** Voettekst onder de werkschermen, waar alleen het compacte logo staat. */
export function PoweredBy() {
  return (
    <footer className="mt-auto flex flex-wrap items-center justify-center gap-x-6 gap-y-2 px-6 py-6">
      <Image
        src="/powered-by-em-launchpad.png"
        alt="powered by EM Launchpad"
        width={199}
        height={14}
        className="h-3.5 w-auto opacity-80"
      />
      <Link href="/privacy" className="text-xs text-ink-soft underline-offset-2 hover:text-ink hover:underline">
        Privacy en gegevens
      </Link>
    </footer>
  );
}

/**
 * Het logo van een school (een data-URL), of niets als de school er geen heeft. `decorative` als de naam van de
 * school er al naast staat, zodat een schermlezer ze niet twee keer voorleest.
 */
export function SchoolLogo({ src, schoolName, className = "", decorative = false }: { src: string | null | undefined; schoolName: string; className?: string; decorative?: boolean }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element -- een data-URL, geen bestand om te optimaliseren
  return <img src={src} alt={decorative ? "" : `Logo van ${schoolName}`} className={`w-auto object-contain ${className}`} data-school-logo />;
}
