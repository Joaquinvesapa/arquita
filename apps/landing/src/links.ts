const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3001";

export const LOGIN_URL = `${appUrl}/login`;

/** Where "Quiero probarlo" goes. While it is null the button keeps its place and does nothing. */
export const TRY_URL: string | null = null;
