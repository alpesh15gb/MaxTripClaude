/** The public address of the site, without a trailing slash (APP_URL in production). */
export const siteUrl = () => (process.env.APP_URL || "https://maxtravel.in").replace(/\/$/, "");
