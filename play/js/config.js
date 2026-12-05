// The Kin Supabase project. The publishable key is meant to ship in apps and web pages;
// row level security on the server decides what each signed-in person can see.
export const SUPABASE_URL = 'https://eldgpxrwzuavxxzdeviw.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_NJQBgoPu4n-oTV1gOXBLzA_wOvPRi_B';

/** Where Google sends people back after signing in. Local copies (http://localhost…) use their own address. */
export const PRODUCTION_URL = 'https://raymondborkowski.github.io/kin-chat/play/';
export const REDIRECT_BASE = location.hostname.endsWith('github.io') ? PRODUCTION_URL : location.origin + location.pathname;

/** Web Push (alerts): the server's VAPID public key, printed by scripts/web_push_keys.sh in the Kin repo.
    Empty means alerts aren't offered yet (the demo still shows them). Public: safe to ship. */
export const WEB_PUSH_PUBLIC_KEY = 'BLhoCeJciqC_MdRVhpH5iZ0qhqm7sAaHfY0zqn8rnqMEOEg9AGFSOSUPReDk7adJp_aLcfBai6JSy6ZOuo3Srwc';

/** Where iPhone users get the app. */
export const GET_APP_URL = 'https://testflight.apple.com/join/9fxE4G1s';

/** Sign in with Apple on the web needs Apple's web Services ID and secret set on the server
    (see docs in the Kin repo). Until then only Google is offered here; the iPhone app has its own Apple sign-in. */
export const APPLE_WEB = false;
