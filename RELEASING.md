# Releasing deadhop on Umbrel

For maintainers, human or agent. The StartOS package
([deadhop/deadhop-payments-startos](https://github.com/deadhop/deadhop-payments-startos))
has a RELEASING.md with the same headings: the two move together.

## How a release reaches Umbrel

```mermaid
flowchart LR
    T["Tag in a component<br/>deadhop/server vX.Y.Z<br/>deadhop/js dashboard-vX.Y.Z"] --> I["release workflow:<br/>multi-arch image on ghcr.io,<br/>GitHub Release naming it by digest"]
    I --> F["follow.yml, daily<br/>(here and in the StartOS repo)"]
    F --> P["pull request on follow/&lt;version&gt;<br/>in both repositories"]
    P --> M["merge both"]
    M --> U["Umbrel offers the update<br/>(it checks the store every 5 min)"]
```

- **A component release never waits for the packages.** The packages follow it.
- **Target:** a follow pull request within a day of the release, merged within 7 days. A
  security fix is followed and merged the same day: start the follow by hand (below).
- **Both platforms move together:** the same version, revision and images, merged the same
  day. `just parity` fails while they differ.

## Versions

A package's version is the server version it ships, plus a packaging revision:

| What changed | `releases/<app>.json` | Umbrel shows | StartOS shows |
| --- | --- | --- | --- |
| New server release 0.2.0 | `version: 0.2.0, revision: 0` | `0.2.0` | `0.2.0:0` |
| Then a new dashboard image, or a packaging-only fix | `revision: 1` | `0.2.0-patch.1` | `0.2.0:1` |
| Next server release 0.3.0 | `version: 0.3.0, revision: 0` | `0.3.0` | `0.3.0:0` |

Only `just bump` writes `releases/<app>.json`, the `image:` lines, `version` and
`releaseNotes`. Never edit a digest by hand.

## Follow a release

**Automatically:** `follow.yml` runs every day at 06:17 UTC. When the newest server or
dashboard release differs from `releases/<app>.json`, it runs `just bump` and `just check`,
then pushes `follow/<version>` and opens a pull request. Where the organization does not let GitHub Actions open pull requests, it opens an
issue instead, titled *Follow: … is ready on follow/<version>*, whose first line opens the pull
request in one click; CI has already run on the branch. The StartOS repository's job does the
same on the same branch name.

**By hand, now** (a security fix, or a release you don't want to wait a day for). Run it in
**both** repositories:

```sh
gh workflow run follow.yml -R deadhop/umbrel
gh workflow run follow.yml -R deadhop/deadhop-payments-startos
# a given release, or a pre-release for testing:
gh workflow run follow.yml -R deadhop/umbrel -f server=v0.2.0 -f dashboard=dashboard-v0.3.0
```

**Locally**, when the workflow cannot (it does the same thing):

```sh
git switch -c follow/0.2.0 origin/main
just bump --server v0.2.0        # or no option: the newest releases
just check
git commit -am "deadhop-payments 0.2.0" && git push -u origin follow/0.2.0 && gh pr create
```

## Merge a follow pull request

Two things to expect on a pull request the job opened:

- GitHub holds its `pull_request` checks until a maintainer approves them (**Approve workflows to
  run** on the pull request): the bot opened it. The `workflow_dispatch` run the job started is
  already there.
- The first dispatched `parity` may fail with *revision* or *image* differences when it ran before
  the twin branch existed. Rerun it (or wait for the approved `pull_request` run): it then compares
  with the twin.

1. Open the pull request here and its twin in the StartOS repository (same branch name).
2. Both are green: `check` (registry, released settings, Umbrel's linter) and `parity`
   (the twin's branch matches).
3. Install it on a test umbrelOS (below): the app starts, the setup page shows, and with
   settings entered the dashboard signs in. For a server release with new behaviour, create
   and pay an invoice on a test chain. Say in the pull request what you checked, or why you
   skipped it.
4. Merge both, this one first (Umbrel updates as soon as it is merged), then the StartOS one,
   and tag it there (its RELEASING.md).

Stop instead of merging when a check fails twice, the twin is red, or either pull request
gained commits nobody reviewed.

## Test a release candidate

Before a final release, a pre-release (`vX.Y.Z-rc.N`, `dashboard-vX.Y.Z-rc.N`) can be packaged on a
branch without touching main:

```sh
git switch -c follow/X.Y.Z-rc.N origin/main
just bump --pre                 # the newest pre-releases
just check && git commit -am "deadhop-payments X.Y.Z-rc.N" && git push -u origin HEAD
```

Install it on the test umbrelOS (*Test on an umbrelOS*) over the current version and check that
the update keeps the service key (`docker exec deadhop-payments_server_1 cat /data/server.pubkey`),
the settings and the invoices. Then close the branch: pre-releases never go to main.

## A packaging-only fix

A change to `docker-compose.yml`, the manifest text or the profile, with the same images:

1. Make the change on a branch `follow/<version>-patch.<N>`. A profile change goes into the
   StartOS repository too, on the same branch name.
2. `just bump --revision --notes "what changed for users"` in **both** repositories, so the
   revision matches.
3. Pull requests in both, merged as above.

## Test on an umbrelOS

The fastest way is a test umbrelOS (an x86 VM from `umbrelos-amd64.img`, or a spare device)
with Bitcoin Node on **regtest** or **signet** and Electrs:

```sh
# On your machine: copy the app from your branch into the test device's
# copy of this store (the store must have been added once in the UI).
rsync -av --exclude .gitkeep deadhop-payments/ umbrel@umbrel.local:/home/umbrel/umbrel/app-stores/deadhop-umbrel-github-*/deadhop-payments/
# On the device, as root:
umbreld client apps.install.mutate --appId deadhop-payments
umbreld client apps.state.query --appId deadhop-payments
umbreld client apps.logs.query --appId deadhop-payments
```

## When parity fails

`just parity` compares this repository with the StartOS one: version, revision, images,
`profile/<app>.json` and `scripts/release-lib.mjs`.

- **On a pull request:** the twin pull request is missing or behind. Run the follow job there,
  or make the same change there.
- **On main** (`ci` warns, the daily `follow` job fails): one repository was merged without the
  other. Merge the twin, or bump the lagging one to the same release.
- **`release-lib.mjs` differs:** it is shared byte for byte. Copy the newer one across in
  both pull requests.

## The official Umbrel App Store (later)

Once the beta has run on this store, an app can be submitted to Umbrel's own App Store as a
pull request to [getumbrel/umbrel-apps](https://github.com/getumbrel/umbrel-apps). Copy the
app directory, drop `icon`, set `gallery: []` and `releaseNotes: ""`, keep the id, and follow
their pull request template. After acceptance, each release is a pull request there too,
opened from the merged follow pull request here.

## Rules for agents

- Follow these steps; never edit a release file, digest, `version` or `releaseNotes` by hand.
- Never merge a follow pull request whose twin is red or missing, and never merge past a failing
  check: rerun once, then stop and report.
- Merging and tagging are maintainer actions: do them only when a maintainer asked for that
  release.
