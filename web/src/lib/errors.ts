// Foutmeldingen van Better Auth in het Nederlands. Onbekende codes vallen terug op een algemene zin.
const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Dat e-mailadres of wachtwoord klopt niet.",
  PASSWORD_TOO_SHORT: "Kies een wachtwoord van minstens 8 tekens.",
  USER_ALREADY_EXISTS: "Er bestaat al een account met dit e-mailadres. Meld je aan.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Er bestaat al een account met dit e-mailadres. Meld je aan.",
  INVALID_EMAIL: "Dat e-mailadres klopt niet.",
  USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION: "Deze persoon werkt al mee aan deze school.",
  USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION: "Deze persoon is al uitgenodigd.",
  YOU_ARE_NOT_ALLOWED_TO_INVITE_USERS_TO_THIS_ORGANIZATION: "Je mag geen collega's uitnodigen in deze school.",
  YOU_ARE_NOT_ALLOWED_TO_INVITE_USER_WITH_THIS_ROLE: "Je mag niemand met deze rol uitnodigen.",
  INVITATION_NOT_FOUND: "Deze uitnodiging bestaat niet meer of is verlopen.",
  YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION:
    "Deze uitnodiging is voor een ander e-mailadres. Meld je aan met het adres waarop je uitgenodigd bent.",
  YOU_ARE_NOT_ALLOWED_TO_CANCEL_THIS_INVITATION: "Je mag deze uitnodiging niet intrekken.",
  YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_MEMBER: "Je mag de rol van deze collega niet aanpassen.",
  YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER: "Je mag deze collega niet verwijderen.",
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_WITHOUT_AN_OWNER: "Een school heeft altijd minstens één beheerder nodig.",
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER: "Een school heeft altijd minstens één beheerder nodig.",
  EMAIL_NOT_VERIFIED: "Bevestig eerst je e-mailadres via de link in de mail die we stuurden.",
  INVALID_TOKEN: "Deze link is verlopen of al gebruikt. Vraag een nieuwe aan.",
  PASSWORD_TOO_LONG: "Kies een korter wachtwoord.",
  ORGANIZATION_MEMBERSHIP_LIMIT_REACHED: "Deze school heeft het maximum aantal leden bereikt.",
  INVALID_PASSWORD: "Dat wachtwoord klopt niet.",
  SESSION_EXPIRED: "Meld je opnieuw aan en probeer het daarna nog eens.",
  SESSION_NOT_FRESH: "Meld je opnieuw aan en probeer het daarna nog eens.",
  CREDENTIAL_ACCOUNT_NOT_FOUND: "Dit account heeft geen wachtwoord: je meldt je aan via Microsoft of Google.",
  YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_ORGANIZATION: "Alleen een beheerder mag de school verwijderen.",
  YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_ORGANIZATION: "Alleen een beheerder mag de naam van de school wijzigen.",
  INVALID_CODE: "Die code klopt niet. Kijk of de tijd op je telefoon juist staat en typ de nieuwste code.",
  INVALID_BACKUP_CODE: "Die reservecode klopt niet of werd al gebruikt.",
  INVALID_TWO_FACTOR_COOKIE: "Dat duurde te lang. Meld je opnieuw aan met je e-mailadres en wachtwoord.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Te veel pogingen. Meld je opnieuw aan.",
  ACCOUNT_TEMPORARILY_LOCKED: "Te veel foute codes. Je account is een kwartier geblokkeerd; probeer het daarna opnieuw.",
  TOTP_NOT_ENABLED: "Tweestapsverificatie staat niet aan voor dit account.",
  TWO_FACTOR_NOT_ENABLED: "Tweestapsverificatie staat niet aan voor dit account.",
};

/** Wat Better Auth terugstuurt als er te veel pogingen na elkaar komen (HTTP 429). */
export const rateLimitMessage =
  "Er zijn net te veel pogingen gedaan vanaf dit netwerk (op school delen collega's vaak hetzelfde). Wacht een minuut en probeer het opnieuw.";

/** Een fout van de Better Auth-client in het Nederlands, ook als er te veel pogingen waren. */
export function authErrorMessage(error: { code?: string; status?: number } | null | undefined, fallback: string): string {
  // Een bekende code gaat voor: een geblokkeerd account (tweestapsverificatie) is ook status 429.
  if (error?.code && messages[error.code]) return messages[error.code];
  return error?.status === 429 ? rateLimitMessage : fallback;
}

export function dutchError(code: string | undefined, fallback: string): string {
  return (code && messages[code]) || fallback;
}
