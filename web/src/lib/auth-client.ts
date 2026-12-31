import { createAuthClient } from "better-auth/react";
import { organizationClient, twoFactorClient } from "better-auth/client/plugins";
import { ac, roles } from "./permissions";

export const authClient = createAuthClient({
  // twoFactorClient zonder doorverwijzing: het aanmeldformulier vraagt zelf de code.
  plugins: [organizationClient({ ac, roles }), twoFactorClient()],
});
