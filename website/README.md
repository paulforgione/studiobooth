# Studio Booth Marketing Site (`studiobooth.app`)

Next.js (App Router) marketing site configured for Vercel with server-side + client-side OS detection, automatic GitHub Releases download links, and centralized copy & visual tokens.

## OS-Adaptive Behavior

The landing page adapts on the server (via `Sec-CH-UA-Platform` and `User-Agent`, with zero layout flash) and can also be previewed via `?os=<platform>` or the footer preview bar:

- **macOS & iOS** (`?os=mac`, `?os=ios`) — Shows the macOS app UI and Apple Silicon `.dmg` download (with a "Copy link for your Mac" helper on iOS).
- **Windows** (`?os=windows`) — Shows the Windows 11 app UI and `.exe` / `.msi` installers.
- **Linux** (`?os=linux`) — Shows the Linux (GTK) app UI and `.AppImage` / `.deb` packages.
- **Android** (`?os=android`) — Surfaces a prominent **Windows / Linux** toggle right in the hero and download section, switching both the UI showcase and installer links in one tap.

## Local Development

```bash
cd website
npm install
npm run dev
```

Open `http://localhost:3000` (or test OS modes via `?os=mac`, `?os=ios`, `?os=windows`, `?os=linux`, `?os=android`).

## Replacing Interactive UI Mockups with Real Screenshots

Drop captured PNG/WebP screenshots into `website/public/screenshots/`:

- `website/public/screenshots/mac.png`
- `website/public/screenshots/windows.png`
- `website/public/screenshots/linux.png`

The server automatically detects these files and swaps them into the OS-native window frames without code changes.

## Iterating on Copy or Visual Design

- **All marketing copy**: [`src/content/copy.ts`](./src/content/copy.ts)
- **Visual design tokens** (palette, fonts, radii, surfaces): [`src/styles/tokens.css`](./src/styles/tokens.css)
- **Layout & component styles**: [`src/styles/site.css`](./src/styles/site.css)

## Deploying to Vercel (`studiobooth.app`)

1. Import `paulforgione/studiobooth` in the [Vercel Dashboard](https://vercel.com/new).
2. Set **Root Directory** to `website`.
3. Vercel automatically detects Next.js and uses `website/vercel.json`.
4. Add `studiobooth.app` (and `www.studiobooth.app` redirecting to apex) under **Project Settings → Domains**.
