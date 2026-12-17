import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { invitationMail, resetPasswordMail, verificationMail } from "./mail-templates";
import { ac, roleLabels, roles, type RoleName } from "./permissions";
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
    nextCookies(), // moet de laatste plugin zijn
  ],
});

export type Session = typeof auth.$Infer.Session;
