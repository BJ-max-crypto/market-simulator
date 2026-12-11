/**
 * Shared Sapian sign-in. Every Sapian app uses the same Clerk instance
 * (clerk.sapian.io). Sign-in happens on the Sapian account portal, then Clerk
 * sends the person back to the app they opened.
 */
export const SAPIAN_SIGN_IN_URL = "https://accounts.sapian.io/sign-in";
export const SAPIAN_SIGN_UP_URL = "https://accounts.sapian.io/sign-up";
export const SAPIAN_AFTER_AUTH_PATH = "/dashboard";
