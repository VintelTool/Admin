# Vintel FX — Website Management Platform

Vintel FX is a multi-customer website-management foundation. Customers can create websites, edit branding and theme settings, manage navigation and social links, connect a custom domain through Vercel, publish public settings, and restore earlier settings versions.

This repository contains the neutral website-management edition. Trading, betting, bot execution, trading authorization, and related integrations are not included.

## Features

- Supabase email/password authentication in the customer panel.
- Multiple websites per customer account.
- Per-site branding, logo URL, tagline and welcome text.
- Theme colors, light/dark/automatic mode, and visitor theme preference.
- Navigation and social-link configuration.
- Draft/published website state.
- Version snapshots and restore endpoint.
- Optional Vercel custom-domain connection and status check.
- Public read-only configuration endpoint.
- Server-side validation and owner checks.
- Supabase row-level security for customer data.

## Requirements

- Node.js 20 or newer.
- A Supabase project.
- Optional Vercel project and API token for custom-domain management.

## Setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the Supabase SQL editor.
3. Enable Email authentication in Supabase.
4. Copy `.env.example` to `.env` and fill in `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_ANON_KEY`, and `PANEL_ORIGIN`.
5. Run `npm install`.
6. Edit the `CONFIG` object near the top of `panel/index.html` with the API URL, Supabase URL, and public anon key.
7. Start the API with `npm run dev`.
8. Serve the `panel` directory as static files, for example with `npx serve panel -l 5500`.

Optional custom-domain support requires `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, and optionally `VERCEL_TEAM_ID`.

## Commands

```bash
npm install
npm run typecheck
npm run build
npm start
```

## API

- `GET /health`
- `GET /public/config?host=example.com`
- `GET /api/sites`
- `POST /api/sites`
- `GET /api/sites/:id`
- `PUT /api/sites/:id`
- `GET /api/sites/:id/versions`
- `POST /api/sites/:id/restore/:version`
- `POST /api/sites/:id/domain`
- `GET /api/sites/:id/domain/status`

All `/api/*` routes require a Supabase access token in the Authorization bearer header. The service-role key and Vercel token must remain server-side.

## Project structure

```text
.
├── panel/
│   └── index.html
├── src/
│   ├── server.ts
│   └── settings.ts
├── supabase/
│   └── schema.sql
├── .env.example
├── .gitignore
├── package.json
└── tsconfig.json
```

## Deployment notes

Deploy the API as a Node.js service and serve `panel/` as static files. Configure HTTPS, the exact panel origin, Supabase environment variables, and the Supabase schema before production use. The optional domain feature requires Vercel API credentials.

A successful build does not replace testing the Supabase project, domain configuration, DNS, and production environment variables.
