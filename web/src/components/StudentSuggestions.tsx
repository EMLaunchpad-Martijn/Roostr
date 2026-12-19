"use client";

import { sameStudentWrittenOtherwise, type KnownStudent } from "@/lib/students";

/**
 * Suggesties bij het invullen van de initialen van een leerling: de leerlingen die Roostr al kent in de gekozen klas
 * (als `<datalist>`, koppel het veld met `list={id}`). Staat dezelfde leerling er al anders geschreven, dan zegt een
 * regel dat Roostr het als dezelfde leerling ziet, met een knop om de bekende schrijfwijze over te nemen.
 */
export function StudentSuggestions(props: { id: string; known: KnownStudent[]; label: string; classId: string; className?: string; onUse: (label: string) => void }) {
  const inClass = props.known.filter((s) => s.classId === props.classId);
  const other = sameStudentWrittenOtherwise(props.known, props.label, props.classId);
  return (
    <>
      <datalist id={props.id} data-known-students>
        {inClass.map((s) => (
          <option key={s.label} value={s.label} />
        ))}
      </datalist>
      {other && (
        <p className="basis-full text-sm text-ink-soft" data-student-written-otherwise>
          Roostr kent deze leerling{props.className ? ` in ${props.className}` : ""} al als {other} en ziet het als dezelfde leerling.{" "}
          <button type="button" onClick={() => props.onUse(other)} className="font-medium underline underline-offset-2">
            Schrijf {other}
          </button>
        </p>
      )}
    </>
  );
}
