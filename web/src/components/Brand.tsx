import Image from "next/image";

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

/** Voettekst onder de werkschermen, waar alleen het compacte logo staat. */
export function PoweredBy() {
  return (
    <footer className="mt-auto flex justify-center px-6 py-6">
      <Image
        src="/powered-by-em-launchpad.png"
        alt="powered by EM Launchpad"
        width={199}
        height={14}
        className="h-3.5 w-auto opacity-80"
      />
    </footer>
  );
}
