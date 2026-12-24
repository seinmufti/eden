/** "/eden" when hosted, empty locally. Add it to fetch calls; links get it for free. */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Keeps the session cookie away from the other apps on the same domain. */
export const cookieOptions = { path: BASE_PATH || "/" };
