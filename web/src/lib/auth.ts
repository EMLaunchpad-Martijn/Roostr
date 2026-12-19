import { fixedWindowLimiter } from "./rate-limit";
import { clientIpHeader } from "./client-ip";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization, twoFactor } from "better-auth/plugins";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { accountExit, exitBlockMessage } from "./account";
import { invitationMail, resetPasswordMail, verificationMail } from "./mail-templates";
import { ac, roleLabels, roles, type RoleName } from "./permissions";
import { deleteSchools, listExitMemberships } from "./server/account";
import { mailEnabled, sendMail } from "./server/mail";

const socialProviders: Parameters<typeof betterAuth>[0]["socialProviders"] = {};
if (process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET) {
  socialProviders.microsoft = {
    clientId: process.env.MICROSOFT_CLIENT_ID,
    clientSecret: process.env.MICROSOFT_CLIENT_SECRET,
    // "common" laat schoolaccounts van elke Microsoft 365-tenant toe.
    tenantId: process.env.MICROSOFT_TENANT_ID ?? "common",
  };
}
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  socialProviders.google = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  };
}

export const enabledSocialProviders = Object.keys(socialProviders) as ("microsoft" | "google")[];

export const auth = betterAuth({
  appName: "Roostr",
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // Met een mailserver moet je je e-mailadres bevestigen voor je verder kan.
    requireEmailVerification: mailEnabled(),
    revokeSessionsOnPasswordReset: true,
    async sendResetPassword({ user, url }) {
      await sendMail(user.email, resetPasswordMail({ name: user.name, url }));
    },
  },
  emailVerification: {
    sendOnSignUp: mailEnabled(),
    sendOnSignIn: mailEnabled(),
    autoSignInAfterVerification: true,
    async sendVerificationEmail({ user, url }) {
      await sendMail(user.email, verificationMail({ name: user.name, url }));
    },
  },
  socialProviders,
  // Better Auth laat standaard maar 3 aanmeldingen per 10 seconden toe per IP-adres. Op een school zitten alle
  // collega's achter hetzelfde adres: 's ochtends lukte aanmelden dan niet voor wie tegelijk begon. Per minuut
  // mogen er 30 per adres, in een vast venster (lib/rate-limit.ts); dat blijft traag genoeg om geen wachtwoorden te
  // kunnen raden.
  // Het adres van de bezoeker staat in een eigen kop die de route voor /api/auth zet (zie lib/client-ip.ts).
  advanced: { ipAddress: { ipAddressHeaders: [clientIpHeader, "x-forwarded-for"] } },
  rateLimit: {
    // Een vast venster per minuut in plaats van het schuivende venster van Better Auth (zie lib/rate-limit.ts).
    customStorage: fixedWindowLimiter(),
    customRules: {
      "/sign-in/email": { window: 60, max: 30 },
      "/sign-up/email": { window: 60, max: 30 },
      // Ook de code van de tweestapsverificatie (standaard 3 per 10 seconden per adres). Een account blokkeert
      // zelf na te veel foute codes, dus raden blijft onmogelijk.
      "/two-factor/verify-totp": { window: 60, max: 30 },
      "/two-factor/verify-backup-code": { window: 60, max: 30 },
    },
  },
  user: {
    deleteUser: {
      enabled: true,
      // Een school blijft nooit achter zonder beheerder; een school zonder andere leden verdwijnt mee.
      async beforeDelete(user) {
        const exit = accountExit(await listExitMemberships(user.id));
        if (exit.blocked.length > 0) throw new APIError("BAD_REQUEST", { code: "ONLY_ADMIN_OF_A_SCHOOL", message: exitBlockMessage(exit.blocked) });
        await deleteSchools(exit.removed.map((m) => m.schoolId));
      },
    },
  },
  plugins: [
    organization({
      ac,
      roles,
      creatorRole: "beheerder",
      // Met een mailserver gaat de uitnodiging per e-mail; de link staat ook altijd in Roostr om te kopiëren.
      async sendInvitationEmail(data) {
        const origin = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
        try {
          await sendMail(
            data.email,
            invitationMail({
              schoolName: data.organization.name,
              inviterName: data.inviter.user.name,
              roleLabel: roleLabels[data.role as RoleName] ?? data.role,
              url: `${origin}/uitnodiging/${data.id}`,
            }),
          );
        } catch (e) {
          // De uitnodiging bestaat al; ze mislukt niet omdat de mailserver hapert.
          console.error("Uitnodiging per e-mail versturen lukte niet:", e);
        }
      },
    }),
    // Tweestapsverificatie met een code uit een app (Microsoft Authenticator, Google Authenticator, ...).
    // Het geheim en de reservecodes staan versleuteld in de database; na tien foute codes een kwartier op slot.
    twoFactor({ issuer: "Roostr", backupCodeOptions: { amount: 10, length: 10 } }),
    nextCookies(), // moet de laatste plugin zijn
  ],
});

export type Session = typeof auth.$Infer.Session;
