// The Kin Supabase project. The publishable key is meant to ship in apps and web pages;
// row level security on the server decides what each signed-in person can see.
export const SUPABASE_URL = 'https://eldgpxrwzuavxxzdeviw.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_NJQBgoPu4n-oTV1gOXBLzA_wOvPRi_B';

/** Where Google sends people back after signing in. Local copies (http://localhost…) use their own address. */
export const PRODUCTION_URL = 'https://raymondborkowski.github.io/kin-chat/play/';
export const REDIRECT_BASE = location.hostname.endsWith('github.io') ? PRODUCTION_URL : location.origin + location.pathname;

/** Where iPhone users get the app. */
export const GET_APP_URL = 'https://testflight.apple.com/join/9fxE4G1s';
