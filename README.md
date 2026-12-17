# MyHub — Your Personal Space

MyHub is a React, TypeScript, Vite, and Tauri desktop application. Authentication uses Supabase email and password.

## Configure Supabase

Copy `.env.example` to `.env.local` and set the Supabase project URL and publishable key. Do not commit `.env.local` or service-role keys. In Supabase Authentication settings, enable email/password sign-in, set the site's URL to your deployed web origin, and add that origin to the allowed redirect URLs. For the desktop app, also allow `myhub://auth/callback` so confirmation links can return to the installed app.

## Deploy the web app

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the hosting provider's build environment, then run:

```sh
npm ci
npm run build
```

Publish the generated `dist/` directory as a static site. Configure the host to serve `index.html` for application routes. Email confirmation returns to the deployed site's origin and the browser completes the PKCE session.

## Build the Windows desktop installer

For a local build, configure `.env.local`, then run:

```sh
npm ci
npm run tauri build
```

The Windows installer is generated under `src-tauri/target/release/bundle/nsis/`.

To publish a prerelease with GitHub Actions, configure repository Actions secrets named `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, then push a version tag such as `v0.1.1`. The workflow in `.github/workflows/release-windows.yml` builds and attaches the NSIS installer to a GitHub prerelease.
