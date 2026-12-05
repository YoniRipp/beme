/**
 * Private mode — the one definition of "who may use this deployment".
 *
 * With `OWNER_EMAIL` unset the app is open, exactly as it always was. With it set, the
 * deployment belongs to that one account:
 *
 * - no new accounts: `register` refuses, and social sign-in refuses before
 *   `findOrCreateProviderUser` can create one;
 * - no other sign-ins: password and social login refuse any other email;
 * - no other sessions: `middleware/auth.ts` and `ws/voiceStreaming.ts` refuse a token whose
 *   email is not the owner's, so a token issued before the switch stops working too.
 *
 * Other accounts are not deleted — turning private mode off by unsetting the variable gives
 * them back exactly as they were.
 *
 * The MCP shared-secret path is not a user sign-in and is not affected: it impersonates
 * `TRACKVIBE_MCP_USER_ID`, which the deployment's operator chose.
 */
import { config } from '../config/index.js';

export function isPrivateMode(): boolean {
  return Boolean(config.ownerEmail);
}

/** True when the account with this email may sign in. Always true outside private mode. */
export function isAllowedAccount(email: string | null | undefined): boolean {
  if (!config.ownerEmail) return true;
  return typeof email === 'string' && email.trim().toLowerCase() === config.ownerEmail;
}

export const PRIVATE_MODE_MESSAGE = 'This app is private.';
export const SIGNUPS_CLOSED_MESSAGE = 'Sign-ups are closed.';
