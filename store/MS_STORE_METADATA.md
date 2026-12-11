# HomeCue — Microsoft Store Metadata (EN)

> All user-visible store copy is English. Product name: **HomeCue**. Publisher: **LxStudio**.

## Identity

| Field | Value |
|---|---|
| Product name | HomeCue — Home maintenance reminders in your calendar |
| Publisher | LxStudio |
| Category | Productivity |
| Age rating | Everyone (E) — no adult content, no data collection beyond local processing |
| Primary language | English (United States) |
| Price tier | Free with optional one-time Pro upgrade ($12 one-time) via Paddle (out-of-band) |

## PWABuilder inputs

| Field | Value |
|---|---|
| App URL | https://lm203688.github.io/homecue-lx/ |
| Web manifest URL | https://lm203688.github.io/homecue-lx/manifest.webmanifest |
| Package name | com.lxstudio.homecue |
| Publisher display name | LxStudio |
| Support URL | https://lm203688.github.io/homecue-lx/ |

## Short description (43 chars, limit 100)

> Home maintenance reminders in your calendar

## Long description

Build a home profile, get a seasonal maintenance plan from a local rule engine, and export ICS reminders into any calendar. Mark tasks done and keep a local record. No servers, no accounts, no telemetry, no smart home connection.

**Everything is stored on your device.** No servers, no accounts, no telemetry.

**Free** — no account, no sign-up:
- 1 home profile per month

**Pro (one-time, via Paddle)**: Everything in Free, no monthly limits ($12 once).

**FAQ**

- **Does it connect to my smart home?** No. v1 works from the home profile you enter and a local rule engine. It does not connect to any device, thermostat or dispatching service.
- **Where is my home profile stored?** On your device in IndexedDB. Nothing is uploaded to us.
- **Does it use AI?** No. The plan is generated locally by a deterministic rule engine, so it works offline and needs no key.
- **What does Pro cost?** $12 one-time, no subscription.

## Keywords (8)

home maintenance, homeowner, reminder, household, maintenance schedule, hvac filter, gutters, local

## Screenshots (1920×1080, English captions — CAPTURE ON A REAL DEVICE BEFORE SUBMITTING)

| File | Caption |
|---|---|
| `screenshots/01-shot1.png` | A local rule engine builds a seasonal maintenance plan from your home profile |
| `screenshots/02-shot2.png` | Common systems included: boiler, HVAC filter, smoke battery, roof, gutters |
| `screenshots/03-shot3.png` | Next-due dates align to the season and shift when you mark a task done |
| `screenshots/04-shot4.png` | Export ICS reminders into any calendar (Google, Apple, Outlook) |
| `screenshots/05-shot5.png` | Export the plan as CSV for a paper record |

## Icons

- 44×44 (store), 50×50, 120×120, 192×192, 512×512 (repo `icons/`, all generated at assembly).
- Design: product icon glyph, no text.

## Legal / privacy URLs (live)

- Privacy policy: https://lm203688.github.io/homecue-lx/pages/privacy.html
- Terms of service: https://lm203688.github.io/homecue-lx/pages/terms.html
- Refund policy: https://lm203688.github.io/homecue-lx/pages/refund.html

## Release notes

v1.0.0 initial release.

## Open item — out-of-band Paddle (O3)

The Pro upgrade is purchased through **Paddle** (out-of-band checkout), not Microsoft IAP. This path is validated live on PicPress Pro and TextLoom (both MSIX + out-of-band Paddle). If certification flags in-app payments, submit the free-tier store build and keep the PWA (with Paddle Pro) as the full version.
