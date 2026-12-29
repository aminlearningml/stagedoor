import { organizers } from "./concerts.ts";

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
    roleName: "staff",
    organizer: organizers.amsterdam,
    email: "staff@example.com",
    passphrase: "lantern-staff",
  },
];
