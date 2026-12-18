/** Voor een beheerder: alles van de school in één bestand, om te bewaren of op een andere plaats terug te zetten. */
export function BackupDownload({ organizationId }: { organizationId: string }) {
  return (
    <section className="mt-8 rounded-xl bg-paper p-6" aria-labelledby="backup-title" data-backup>
      <h2 id="backup-title" className="text-lg font-semibold">
        Back-up
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Download alles van deze school in één bestand: de gegevens, alle roosterversies met hun opmerkingen, de vervangingen,
        toezichten, begeleiding, overleg, klassenraden, het oudercontact, de examens, de activiteiten, de toetsen, de reservaties
        en wie in het team zit (met naam en e-mailadres). Bewaar het op een veilige plaats. Bij Mijn scholen zet je het terug als
        een nieuwe school. Geheime links (scherm, digibord, agenda, rooster voor ouders) gaan niet mee: die maak je daarna opnieuw.
      </p>
      <a
        href={`/api/back-up?school=${organizationId}`}
        download
        className="mt-4 inline-block rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-ink-deep"
      >
        Back-up downloaden
      </a>
    </section>
  );
}
