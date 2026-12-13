/**
 * Shared Sapian sign-in. Every Sapian app uses the same Clerk instance
 * (clerk.sapian.io). Sign-in happens on the Sapian account portal, then Clerk
 * sends the person back to the app they opened.
 */
export const SAPIAN_SIGN_IN_URL = "https://accounts.sapian.io/sign-in";
export const SAPIAN_SIGN_UP_URL = "https://accounts.sapian.io/sign-up";

/** The simulator is served at this path on simulate.sapian.io. */
export const SAPIAN_APP_BASE_PATH = "/workspace";
export const SAPIAN_APP_ORIGIN = "https://simulate.sapian.io";
export const SAPIAN_AFTER_AUTH_PATH = `${SAPIAN_APP_BASE_PATH}/dashboard`;
/** Absolute, so the account portal returns here instead of the instance home (sapian.io). */
export const SAPIAN_AFTER_AUTH_URL = `${SAPIAN_APP_ORIGIN}${SAPIAN_AFTER_AUTH_PATH}`;

/** The marketing page for the bare domain. */
export const SAPIAN_MARKETING_URL = "https://benjaminje123.wixstudio.com/simulate";
