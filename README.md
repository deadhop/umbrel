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
| [deadhop lnaddr](deadhop-lnaddr/) | The node half of a Lightning address (`you@yourdomain.com`) for a node with no open port: makes invoices for your gateway over Nostr. | umbrelOS 2.0 or later, Lightning Node (LND), and [lnaddr-gateway](https://deadhop.run/docs/lnaddr/quickstart.html) on a public host with your domain |
| [deadhop relay](deadhop-relay/) | Your own Nostr relay for a deadhop service: it carries that service's messages and refuses everything else. | umbrelOS 2.0 or later, and a deadhop service here or elsewhere |

## Install

1. In umbrelOS, open the **App Store**, then **⋯ → Community App Stores**.
2. Paste `https://github.com/deadhop/umbrel` and add it.
3. Open **deadhop**, then **deadhop payments**, **deadhop lnaddr** or **deadhop relay**, and install it. Umbrel
   asks you to install what it needs first (an Electrum server for payments, Lightning Node for
   lnaddr, nothing for relay).
4. Open the app. Its page says what to enter in the app's settings. Right-click the icon, then
   **Settings → Advanced → Environment variables**.

[Run it on Umbrel](https://deadhop.run/docs/deploy-umbrel.html) has every step, with what to
check before your first real payment.

## Reaching your relay

The relay's page lists its addresses and who can use each one.

| Address | Who can use it | What it needs |
| --- | --- | --- |
| `ws://….onion/relay` | deadhop with its relays through Tor, and clients that use Tor | **Remote Tor access** on in Umbrel's settings, and **Relays through Tor** (`DEADHOP_USE_TOR`) on in deadhop payments |
| `wss://relay.example.com` | everyone, customers' browsers included | a tunnel or reverse proxy with your domain, pointed at `http://deadhop-relay_relay_1:7447` |
| `wss://umbrel.local:3091/relay` | browsers on your network that trust your Umbrel's certificate | nothing |

umbrelOS does not tell an app who is connecting, so on Umbrel the relay cannot limit each client
on its own. Its limits apply to all of them together, and connections are kept free for your
service. For a relay that many strangers use, a
[small server](https://deadhop.run/docs/relay/deployment.html) is the better place.

## Updates

The store follows deadhop's releases, usually within a day and always within 7 days of a
release (the same day for a security fix). umbrelOS then offers the update on the app's page.
[RELEASING.md](RELEASING.md) says how each one is made.

## Problems

For problems with the package itself (installing, settings, updates on Umbrel),
[open an issue here](https://github.com/deadhop/umbrel/issues). Problems with deadhop's behaviour
(invoices, payments, the dashboard) go to [deadhop/server](https://github.com/deadhop/server/issues),
lnaddr's to [deadhop/lnaddr](https://github.com/deadhop/lnaddr/issues), and the relay's to
[deadhop/relay](https://github.com/deadhop/relay/issues).

## This repository

| Path | What |
| --- | --- |
| `umbrel-app-store.yml` | The store: id `deadhop`. Every app id starts with `deadhop-`. |
| `<app>/` | An app as umbrelOS installs it: `umbrel-app.yml`, `docker-compose.yml`, its `data/` folders |
| `releases/<app>.json` | What the app ships: the component version, the packaging revision, its images pinned by digest. Only `just bump` writes it. |
| `profile/<app>.json` | The settings the app offers. The StartOS package has the same file. |
| `scripts/` | `umbrel.mjs` (bump, check, parity) and `release-lib.mjs`, shared byte for byte with the StartOS packages |
| `vendor/umbrel-lint/` | Umbrel's own app linter, pinned |

`just check` is the gate. [CONVENTIONS.md](CONVENTIONS.md) has the rules for an app here;
[RELEASING.md](RELEASING.md) the release steps.

## License

[MIT](LICENSE)
