<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://deadhop.run/docs/mark-fog.svg">
  <img alt="deadhop mark" src="https://deadhop.run/docs/mark.svg" width="72">
</picture>

# deadhop for Umbrel

deadhop's community app store for [umbrelOS](https://umbrel.com).

[![CI](https://img.shields.io/github/actions/workflow/status/deadhop/umbrel/ci.yml?branch=main&style=for-the-badge&label=ci)](https://github.com/deadhop/umbrel/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/deadhop/umbrel?style=for-the-badge)](LICENSE)
[![Docs](https://img.shields.io/badge/docs-deadhop.run-e8c547?style=for-the-badge)](https://deadhop.run/docs/deploy-umbrel.html)

</div>

> [!WARNING]
> **Beta.** deadhop is beta software, and there could be bugs. It has only been tested with
> small amounts: start small, with sums you can afford to lose. Known problems are in the
> [open issues](https://github.com/deadhop/umbrel/issues); please report anything else you find.

| App | What | Needs |
| --- | --- | --- |
| [deadhop payments](deadhop-payments/) | On-chain bitcoin payments from a service with no open port: invoices, payments seen and confirmed, a dashboard. Payments go to your own wallet. | umbrelOS 2.0 or later, Bitcoin Node, and Electrs or Fulcrum |

## Install

1. In umbrelOS, open the **App Store**, then **⋯ → Community App Stores**.
2. Paste `https://github.com/deadhop/umbrel` and add it.
3. Open **deadhop**, then **deadhop payments**, and install it. If you have no
   Electrum server, Umbrel asks you to install Electrs or Fulcrum first.
4. Open the app. Its setup page asks a few questions and lists what to enter in the app's
   settings. Right-click the icon, then **Settings → Advanced → Environment variables**.

[Run it on Umbrel](https://deadhop.run/docs/deploy-umbrel.html) has every step, with what to
check before your first real payment.

## Updates

The store follows deadhop's releases, usually within a day and always within 7 days of a
release (the same day for a security fix). umbrelOS then offers the update on the app's page.
[RELEASING.md](RELEASING.md) says how each one is made.

## Problems

For problems with the package itself (installing, settings, updates on Umbrel),
[open an issue here](https://github.com/deadhop/umbrel/issues). Problems with deadhop's behaviour
(invoices, payments, the dashboard) go to [deadhop/server](https://github.com/deadhop/server/issues).

## This repository

| Path | What |
| --- | --- |
| `umbrel-app-store.yml` | The store: id `deadhop`. Every app id starts with `deadhop-`. |
| `<app>/` | An app as umbrelOS installs it: `umbrel-app.yml`, `docker-compose.yml`, its `data/` folders |
| `releases/<app>.json` | What the app ships: the server version, the packaging revision, both images pinned by digest. Only `just bump` writes it. |
| `profile/<app>.json` | The settings the app offers. The StartOS package has the same file. |
| `scripts/` | `umbrel.mjs` (bump, check, parity) and `release-lib.mjs`, shared byte for byte with the StartOS packages |
| `vendor/umbrel-lint/` | Umbrel's own app linter, pinned |

`just check` is the gate. [CONVENTIONS.md](CONVENTIONS.md) has the rules for an app here;
[RELEASING.md](RELEASING.md) the release steps.

## License

[MIT](LICENSE)
