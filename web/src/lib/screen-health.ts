// Is een scherm aan de muur (leraarskamer, digibord, deurbordje) nog bij? Zie ScreenRefresh.tsx.

/** Na zoveel keer de wachttijd zonder nieuwe weergave staat er een melding. */
export const STALE_AFTER = 3;
/** Na zoveel minuten zonder nieuwe weergave laadt een scherm met internet de pagina helemaal opnieuw (en dan hoogstens zo vaak). */
export const RELOAD_AFTER_MIN = 5;

export type ScreenHealth = { stale: boolean; since: string; reload: boolean };

const clock = new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", hour: "2-digit", minute: "2-digit" });

export function screenHealth(input: { now: number; seenAt: number; seconds: number; online: boolean; reloadedAt: number }): ScreenHealth {
  const age = input.now - input.seenAt;
  const stale = age > STALE_AFTER * input.seconds * 1000;
  const wait = RELOAD_AFTER_MIN * 60_000;
  return {
    stale,
    since: clock.format(new Date(input.seenAt)),
    // Zonder internet helpt opnieuw laden niet: dan zou het scherm leeg worden.
    reload: stale && input.online && age > wait && input.now - input.reloadedAt > wait,
  };
}
