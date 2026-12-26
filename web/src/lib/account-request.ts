/**
 * Een uitnodiging uit een accountaanvraag is verlopen als ze niet meer openstaat: aanvaard (dan is de aanvraag al weg),
 * ingetrokken of over de vervaldatum. De roostermaker nodigt dan opnieuw uit.
 */
export function invitationExpired(
  requestStatus: string,
  invitation: { status: string | null; expiresAt: Date | null },
  now: Date = new Date(),
): boolean {
  if (requestStatus !== "uitgenodigd") return false;
  return !(invitation.status === "pending" && invitation.expiresAt !== null && invitation.expiresAt > now);
}
