# Vendored libraries

Committed so the site has no build step and no CDN.

- `preact-htm.js`: htm 3.1.1, `htm/preact/standalone.module.js` (Preact, hooks and htm in one file). MIT.
- `supabase.js`: @supabase/supabase-js 2.120.0 bundled into one ES module with esbuild. MIT.
  To update: in an empty folder, `npm i @supabase/supabase-js esbuild`, put
  `export { createClient } from '@supabase/supabase-js';` in `entry.js`, then run
  `npx esbuild entry.js --bundle --format=esm --minify --target=es2020 --outfile=supabase.js --legal-comments=eof`.
