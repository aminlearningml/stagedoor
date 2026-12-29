import { organizers } from "./concerts.ts";

/** The organisation that support and admin work for. */
export const platformName = "Stagedoor";

/**
 * The accounts that every visitor may use. The passwords are public on purpose (RFC-004). A new
 * password here doesn't reach an account that exists already.
 */
export const demoAccounts = [
  {
    name: "Femke de Wit",
    roleName: "owner",
    organizer: organizers.amsterdam,
    email: "owner@example.com",
    passphrase: "lantern-owner",
  },
  {
    name: "Joris Bakker",
    roleName: "eventManager",
    organizer: organizers.amsterdam,
    email: "staff@example.com",
    passphrase: "lantern-staff",
  },
];

/**
 * Support and admin. Their passwords are public too, so they exist only where compose.yaml sets
 * DEMO_PLATFORM_ACCOUNTS (RFC-005, section 8).
 */
export const platformAccounts = [
  {
    name: "Noa Visser",
    roleName: "support",
    organizer: platformName,
    email: "support@example.com",
    passphrase: "lantern-support",
  },
  {
    name: "Sem de Boer",
    roleName: "admin",
    organizer: platformName,
    email: "admin@example.com",
    passphrase: "lantern-admin",
  },
];
