// De e-mails die Roostr verstuurt: uitnodiging, e-mailadres bevestigen en nieuw wachtwoord.
// Elke mail bestaat als gewone tekst en als eenvoudige HTML met één knop.

import { dayName, type WishPeriod } from "./wish-period";

export type Mail = { subject: string; text: string; html: string };

const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function layout(parts: { subject: string; greeting: string; lines: string[]; button: string; url: string; footer: string }): Mail {
  const text = [parts.greeting, "", ...parts.lines, "", `${parts.button}: ${parts.url}`, "", parts.footer, "", "Roostr"].join("\n");
  // Het logo komt van de webapp zelf; een mailprogramma dat geen afbeeldingen laadt, toont de naam.
  const logo = `${new URL(parts.url).origin}/roostr-logo.png`;
  const html = `<!doctype html>
<html lang="nl">
  <body style="margin:0;padding:32px 16px;background:#eef1f8;font-family:Lexend,Verdana,Arial,sans-serif;color:#00195e;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;">
      <p style="margin:0 0 28px;"><img src="${escape(logo)}" width="134" height="100" alt="Roostr, powered by EM Launchpad" style="display:block;border:0;font-size:22px;font-weight:600;color:#00195e;"></p>
      <p style="margin:0 0 16px;font-size:16px;">${escape(parts.greeting)}</p>
      ${parts.lines.map((line) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;">${escape(line)}</p>`).join("\n      ")}
      <p style="margin:24px 0;">
        <a href="${escape(parts.url)}" style="display:inline-block;background:#00195e;color:#ffffff;text-decoration:none;font-weight:500;padding:12px 22px;border-radius:8px;">${escape(parts.button)}</a>
      </p>
      <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#4a5a8c;">Werkt de knop niet? Kopieer dan deze link naar je browser:<br><span style="word-break:break-all;">${escape(parts.url)}</span></p>
      <p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#4a5a8c;">${escape(parts.footer)}</p>
    </div>
  </body>
</html>`;
  return { subject: parts.subject, text, html };
}

const hello = (name?: string | null) => (name?.trim() ? `Dag ${name.trim()},` : "Dag,");

export function invitationMail(input: { schoolName: string; inviterName?: string | null; roleLabel: string; url: string }): Mail {
  const who = input.inviterName?.trim() || "Een collega";
  return layout({
    subject: `Werk mee aan het rooster van ${input.schoolName}`,
    greeting: "Dag,",
    lines: [
      `${who} nodigt je uit om mee te werken aan het lessenrooster van ${input.schoolName}, als ${input.roleLabel.toLowerCase()}.`,
      "Maak een account met dit e-mailadres of meld je aan, en aanvaard de uitnodiging.",
    ],
    button: "Uitnodiging bekijken",
    url: input.url,
    footer: "Ken je deze school niet? Dan mag je deze mail negeren; er gebeurt niets.",
  });
}

export function wishDecisionMail(input: { name?: string | null; schoolName: string; accepted: boolean; url: string }): Mail {
  return layout({
    subject: input.accepted ? "Je wensen voor het rooster zijn overgenomen" : "Je wensen voor het rooster zijn niet overgenomen",
    greeting: hello(input.name),
    lines: input.accepted
      ? [`De roostermaker van ${input.schoolName} heeft je wensen overgenomen. Ze tellen mee bij de volgende berekening van het rooster.`]
      : [
          `De roostermaker van ${input.schoolName} heeft je wensen bekeken en ze niet overgenomen.`,
          "Spreek hem of haar gerust aan als je wil weten waarom, of geef nieuwe wensen door.",
        ],
    button: "Rooster openen",
    url: input.url,
    footer: `Je krijgt deze mail omdat je wensen doorgaf voor het rooster van ${input.schoolName}.`,
  });
}

/** De periode om wensen door te geven is ingesteld, of een herinnering voor wie nog niets doorgaf. */
export function wishPeriodMail(input: {
  name?: string | null;
  schoolName: string;
  period: WishPeriod;
  // Vandaag als "2027-05-03", om te weten of de periode al loopt.
  today: string;
  reminder: boolean;
  url: string;
}): Mail {
  const until = dayName(input.period.until, input.today);
  const started = input.today >= input.period.from;
  const when = started ? `tot en met ${until}` : `van ${dayName(input.period.from, input.today)} tot en met ${until}`;
  return layout({
    subject: input.reminder
      ? `Herinnering: geef je wensen door voor het rooster van ${input.schoolName}`
      : `Geef je wensen door voor het rooster van ${input.schoolName}`,
    greeting: hello(input.name),
    lines: input.reminder
      ? [
          `Je gaf nog geen wensen door voor het rooster van ${input.schoolName}. Dat kan nog ${when}.`,
          "Duid aan wanneer je niet kan of liever geen les hebt. Heb je geen wensen, dan hoef je niets te doen.",
        ]
      : [
          `Je kan ${when} doorgeven wanneer je niet kan of liever geen les hebt voor het rooster van ${input.schoolName}.`,
          "De roostermaker bekijkt wat je doorgeeft voor het nieuwe rooster gemaakt wordt. Daarna kan het niet meer.",
        ],
    button: "Mijn wensen doorgeven",
    url: input.url,
    footer: `Je krijgt deze mail omdat je als leerkracht gekoppeld bent aan ${input.schoolName} in Roostr.`,
  });
}

export function verificationMail(input: { name?: string | null; url: string }): Mail {
  return layout({
    subject: "Bevestig je e-mailadres voor Roostr",
    greeting: hello(input.name),
    lines: ["Je hebt een account gemaakt bij Roostr. Bevestig je e-mailadres om verder te gaan."],
    button: "E-mailadres bevestigen",
    url: input.url,
    footer: "De link werkt één uur. Heb je geen account gemaakt? Dan mag je deze mail negeren.",
  });
}

export function resetPasswordMail(input: { name?: string | null; url: string }): Mail {
  return layout({
    subject: "Kies een nieuw wachtwoord voor Roostr",
    greeting: hello(input.name),
    lines: ["Je vroeg een nieuw wachtwoord aan voor je account bij Roostr."],
    button: "Nieuw wachtwoord kiezen",
    url: input.url,
    footer: "De link werkt één uur. Heb je dit niet gevraagd? Dan mag je deze mail negeren; je wachtwoord blijft hetzelfde.",
  });
}

export const MAX_MAIL_CHANGES = 12;

/**
 * Het nieuwe rooster is gepubliceerd. Met `changes` (een leerkracht met een account, en er was al een
 * rooster) staat erbij wat er voor die leerkracht verandert; een lege lijst zegt dat er niets verandert.
 */
export function publishedMail(input: { name?: string | null; schoolName: string; url: string; changes?: string[] | null; from?: string | null }): Mail {
  const changes = input.changes;
  const extra = changes && changes.length > MAX_MAIL_CHANGES ? changes.length - MAX_MAIL_CHANGES : 0;
  const changeLines = !changes
    ? []
    : changes.length === 0
      ? ["Voor jou verandert er niets tegenover het vorige rooster."]
      : [
          changes.length === 1 ? "Dit verandert er voor jou:" : `Dit verandert er voor jou (${changes.length} wijzigingen):`,
          ...changes.slice(0, MAX_MAIL_CHANGES).map((c) => `- ${c}`),
          ...(extra > 0 ? [`En nog ${extra} ${extra === 1 ? "wijziging" : "wijzigingen"}: je ziet ze allemaal in Roostr.`] : []),
        ];
  return layout({
    subject: input.from ? `Vanaf ${input.from} geldt een nieuw rooster in ${input.schoolName}` : `Het nieuwe rooster van ${input.schoolName} staat klaar`,
    greeting: hello(input.name),
    lines: [
      input.from
        ? `Vanaf ${input.from} geldt een nieuw lessenrooster in ${input.schoolName}. Tot dan blijft het huidige rooster gelden.`
        : `Het lessenrooster van ${input.schoolName} is gepubliceerd.`,
      ...changeLines,
      "Open Roostr om je eigen rooster te bekijken, af te drukken of in je agenda te zetten.",
    ],
    button: "Mijn rooster bekijken",
    url: input.url,
    footer: `Je krijgt deze mail omdat je lid bent van ${input.schoolName} in Roostr.`,
  });
}

export function approvalRequestMail(input: {
  name?: string | null;
  schoolName: string;
  requesterName?: string | null;
  versionName: string;
  note?: string | null;
  url: string;
}): Mail {
  const who = input.requesterName?.trim() || "De roostermaker";
  return layout({
    subject: `Rooster ter goedkeuring: ${input.versionName}`,
    greeting: hello(input.name),
    lines: [
      `${who} vraagt je goedkeuring voor het rooster "${input.versionName}" van ${input.schoolName}.`,
      ...(input.note?.trim() ? [`Bericht erbij: ${input.note.trim()}`] : []),
      "Bekijk het rooster, schrijf er opmerkingen bij en keur het goed of af.",
    ],
    button: "Rooster bekijken",
    url: input.url,
    footer: `Je krijgt deze mail omdat je in ${input.schoolName} roosters mag goedkeuren.`,
  });
}

export function approvalDecisionMail(input: {
  name?: string | null;
  schoolName: string;
  approverName?: string | null;
  versionName: string;
  approved: boolean;
  note?: string | null;
  url: string;
}): Mail {
  const who = input.approverName?.trim() || "De directie";
  return layout({
    subject: input.approved ? `Goedgekeurd: ${input.versionName}` : `Afgekeurd: ${input.versionName}`,
    greeting: hello(input.name),
    lines: [
      input.approved
        ? `${who} heeft het rooster "${input.versionName}" van ${input.schoolName} goedgekeurd. Je kan het nu publiceren.`
        : `${who} heeft het rooster "${input.versionName}" van ${input.schoolName} afgekeurd.`,
      ...(input.note?.trim() ? [`Opmerking: ${input.note.trim()}`] : []),
    ],
    button: "Rooster openen",
    url: input.url,
    footer: `Je krijgt deze mail omdat je goedkeuring vroeg voor een rooster van ${input.schoolName}.`,
  });
}

/** Aan wie een les of toezicht overneemt: wat, wanneer en waar. */
export function substitutionMail(input: { name?: string | null; schoolName: string; dateText: string; items: string[]; url: string }): Mail {
  return layout({
    subject: `Vervanging op ${input.dateText}`,
    greeting: hello(input.name),
    lines: [
      input.items.length === 1
        ? `Op ${input.dateText} neem je dit over in ${input.schoolName}:`
        : `Op ${input.dateText} neem je deze ${input.items.length} dingen over in ${input.schoolName}:`,
      ...input.items.map((item) => `- ${item}`),
    ],
    button: "Vervangingen bekijken",
    url: input.url,
    footer: `Je krijgt deze mail omdat de roostermaker van ${input.schoolName} je als vervanger koos.`,
  });
}

/** `whenText` met het voorzetsel: "op maandag 4 januari" of "van maandag 4 tot en met vrijdag 8 januari". */
export function substitutionCancelledMail(input: { name?: string | null; schoolName: string; whenText: string; items: string[]; url: string }): Mail {
  return layout({
    subject: `Vervanging valt weg ${input.whenText}`,
    greeting: hello(input.name),
    lines: [
      input.items.length === 1
        ? `Dit neem je ${input.whenText} niet meer over in ${input.schoolName}:`
        : `Deze ${input.items.length} dingen neem je ${input.whenText} niet meer over in ${input.schoolName}:`,
      ...input.items.map((item) => `- ${item}`),
      "Je hoeft er niets voor te doen.",
    ],
    button: "Mijn dag bekijken",
    url: input.url,
    footer: `Je krijgt deze mail omdat de roostermaker van ${input.schoolName} de vervangingen wijzigde.`,
  });
}

export function lessonMovedMail(input: { name?: string | null; schoolName: string; dateText: string; items: string[]; url: string }): Mail {
  return layout({
    subject: `Je les verandert op ${input.dateText}`,
    greeting: hello(input.name),
    lines: [
      input.items.length === 1
        ? `Op ${input.dateText} staat deze les van je in ${input.schoolName} op een ander lesuur of in een ander lokaal:`
        : `Op ${input.dateText} staan deze ${input.items.length} lessen van je in ${input.schoolName} op een ander lesuur of in een ander lokaal:`,
      ...input.items.map((item) => `- ${item}`),
      "Dat is alleen voor die dag.",
    ],
    button: "Mijn dag bekijken",
    url: input.url,
    footer: `Je krijgt deze mail omdat de roostermaker van ${input.schoolName} je les verschoof.`,
  });
}

export function interimMail(input: { name?: string | null; schoolName: string; teacherName: string; fromText: string; untilText: string; url: string }): Mail {
  const period = input.fromText === input.untilText ? `op ${input.fromText}` : `van ${input.fromText} tot en met ${input.untilText}`;
  return layout({
    subject: `Je neemt de lessen van ${input.teacherName} over`,
    greeting: hello(input.name),
    lines: [
      `Je bent interim voor ${input.teacherName} in ${input.schoolName}, ${period}.`,
      "Je neemt de lessen en toezichten van die collega over, op de uren dat je kan. In Mijn dag zie je elke dag wat je hebt, met het lokaal en de klas.",
    ],
    button: "Mijn dag bekijken",
    url: input.url,
    footer: `Je krijgt deze mail omdat de roostermaker van ${input.schoolName} je als interim inplande.`,
  });
}

export function absenceReportedMail(input: { name?: string | null; teacherName: string; schoolName: string; dateText: string; partText: string; note: string; url: string }): Mail {
  return layout({
    subject: `${input.teacherName} is afwezig op ${input.dateText}`,
    greeting: hello(input.name),
    lines: [
      `${input.teacherName} meldde zich afwezig op ${input.dateText} (${input.partText}) in ${input.schoolName}.`,
      ...(input.note ? [`Opmerking: ${input.note}`] : []),
      "Kies wie de lessen en toezichten overneemt.",
    ],
    button: "Vervangingen regelen",
    url: input.url,
    footer: `Je krijgt deze mail omdat je in ${input.schoolName} vervangingen regelt.`,
  });
}
