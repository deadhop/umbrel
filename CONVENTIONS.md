# Conventions for a deadhop app on Umbrel

Every app in this store follows these rules. `just check` enforces each one marked ✓, so a new
app or a change that breaks one fails CI.

## Naming

✓ The app id is `deadhop-<product>` (`deadhop-payments`, `deadhop-lnaddr`,
`deadhop-relay`) and equals its directory. umbrelOS hides apps of a community store whose id
does not start with the store id, and an id can never change after a release.

The StartOS package has the same id, in a repository named `deadhop/<id>-startos`.

`name` is `deadhop <product>`, with `developer: deadhop` and `website: https://deadhop.run`.
`support` is this repository's issues, and `repo` is the component's repository.

`port` is unique across Umbrel's App Store. Search umbrel-apps before choosing one (40000–49999
are reserved).

## Manifest (`umbrel-app.yml`)

The manifest sets `manifestVersion: 2.0`, because the apps use the settings panel
(`environment:`) and HTTPS. `storage: {dataRoot: data}` lets users move the data to an external
drive.

✓ `environment:` lists exactly the settings in `profile/<app>.json`, in order, with the same
services, options, default and note. Change the profile first, since the StartOS package reads
the same file.

`requiresHttps: true` is set when the dashboard signs in with passkeys (a secure context).
`icon` and `gallery` point at deadhop.run (`/favicon.svg`, `/shots/…`), never at a copy kept
here.

✓ `version` and `releaseNotes` are written by `just bump`. Never edit them.

`description` starts with what to have ready before installing.

## Compose (`docker-compose.yml`)

✓ `image:` lines are written by `just bump` from `releases/<app>.json`. They name public
`ghcr.io/deadhop/*` images, multi-arch (amd64 and arm64), pinned as `name:tag@sha256:…`.

✓ Every service but `app_proxy` has `user: "1000:1000"`, `restart: on-failure`,
`read_only: true`, `cap_drop: [ALL]`, `security_opt: ["no-new-privileges:true"]`,
`mem_limit` and `pids_limit`. Writable scratch space is a `tmpfs`. Umbrel's linter warns that
`security_opt` needs a reason. The reason is that it is the same hardening as deadhop's own
`compose.yaml`.

✓ No `ports`, `build`, `network_mode`, `privileged`, `cap_add`, `devices` or `pid`. deadhop
services make outbound connections only, and the dashboard is reached through `app_proxy`. deadhop relay
accepts connections, also through `app_proxy`: its `PROXY_AUTH_WHITELIST` names `/relay` and
nothing else, so the operator page stays behind the Umbrel login.

✓ Volumes are bind mounts under `${APP_DATA_DIR}/data/` only, each with a `.gitkeep` so it
exists with the right owner. The one exception is listed in `OTHER_MOUNTS` in
`scripts/umbrel.mjs`: deadhop lnaddr mounts `${APP_LIGHTNING_NODE_DATA_DIR}:/lnd:ro`, LND's data,
read-only, as every Umbrel app that uses LND does. It reads `invoice.macaroon` and `tls.cert`
from it and nothing else. umbrelOS offers no narrower mount: LND's credentials are files in its
data directory.

✓ A user setting (one in the profile) appears in compose only to give its default. umbrelOS
adds the value the user enters on top of this file. Leaving the others out is what lets a fresh
install wait in setup mode instead of starting half configured.

✓ Each app sets what only the package knows, listed as `fixed` for the app in
`scripts/release-lib.mjs`. deadhop payments sets `DEADHOP_ELECTRUM` (from
`APP_ELECTRS_NODE_IP`/`_PORT`, which is electrs, or Fulcrum, which implements the same
protocol), `DEADHOP_NETWORK` (from `APP_BITCOIN_NETWORK`) and `DEADHOP_DASHBOARD_PLATFORM:
umbrel`. deadhop lnaddr sets `LNADDR_NODE_PLATFORM: umbrel` and LND's address, macaroon,
certificate and network. deadhop relay sets `DEADHOP_RELAY_PLATFORM: umbrel` and the addresses
umbrelOS gives the app.

✓ Every setting name (`DEADHOP_*`, `LNADDR_NODE_*`) is a setting of the release the app ships.

## What an app never does

An app never holds a key that can spend. Payments go to the user's own account key, and
deadhop lnaddr uses LND's invoice macaroon, which makes and looks up invoices only. It never
derives a secret from `APP_SEED` for anything wallet-related (Umbrel forbids it, and deadhop does
not need one). It never asks the user to use SSH or a terminal for normal use, because setup
happens in the dashboard and Umbrel's settings panel.

## Adding an app

1. Copy `deadhop-payments/` to `deadhop-<product>/` and adapt it under these rules.
2. Add `releases/deadhop-<product>.json` (version `0.0.0`, then `just bump`) and
   `profile/deadhop-<product>.json`.
3. Create `deadhop/deadhop-<product>-startos` from the payments one, with the same profile.
   Both must exist before `just parity` passes.
4. Add the app to `APPS` in `scripts/release-lib.mjs` (its images, setting prefix, fixed
   settings and follow branch), add it to the matrix in `.github/workflows/follow.yml`, and copy
   `release-lib.mjs` to every StartOS repository.
