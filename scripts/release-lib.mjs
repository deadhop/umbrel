// Shared by deadhop/umbrel and the deadhop/*-startos repositories, byte for
// byte: `just parity` fails when the copies differ. Change it in all of them.
//
// What a packaged release is: the version of the component it follows, a
// packaging revision (0 for each new component version, +1 for a new image of
// another kind or a packaging-only fix) and the app's images, each pinned as
// name:tag@sha256.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const IMAGE_REF = /^(ghcr\.io\/deadhop\/[a-z0-9-]+):([0-9A-Za-z.+-]+)@(sha256:[0-9a-f]{64})$/;
export const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/;

/**
 * Every packaged app, by its id. `images`: each image the app runs, the
 * repository whose releases carry it, their tag prefix, what the release
 * notes call it, and where its sources name their settings. The first image
 * is the one whose version the package takes. `settings`: the prefix of the
 * setting names the released code knows. `fixed`: settings each package sets
 * itself, never offered to the user. `follow`: the follow branch's prefix.
 */
export const APPS = {
  'deadhop-payments': {
    settings: 'DEADHOP_',
    fixed: ['DEADHOP_ELECTRUM', 'DEADHOP_NETWORK', 'DEADHOP_DASHBOARD_PLATFORM'],
    follow: 'follow/',
    images: {
      server: { repo: 'deadhop/server', prefix: 'v', label: 'deadhop server', dirs: ['src', 'crates', 'entrypoint.sh'] },
      dashboard: { repo: 'deadhop/js', prefix: 'dashboard-v', label: 'dashboard', dirs: ['dashboard/deploy', 'dashboard/src/lib'] },
    },
  },
  'deadhop-lnaddr': {
    settings: 'LNADDR_NODE_',
    fixed: [
      'LNADDR_NODE_PLATFORM',
      'LNADDR_NODE_BACKEND',
      'LNADDR_NODE_BACKEND_URL',
      'LNADDR_NODE_BACKEND_SECRET_FILE',
      'LNADDR_NODE_NETWORK',
      // How the node trusts LND's certificate differs by platform: Umbrel pins
      // LND's tls.cert (TLS_CERT_FILE); StartOS checks its bridge's
      // certificate against the authority in it (TLS_CA_FILE).
    ],
    follow: 'follow/lnaddr-',
    images: {
      node: { repo: 'deadhop/lnaddr', prefix: 'v', label: 'deadhop lnaddr', dirs: ['src'] },
    },
  },
  'deadhop-relay': {
    settings: 'DEADHOP_RELAY_',
    fixed: ['DEADHOP_RELAY_PLATFORM', 'DEADHOP_RELAY_PLATFORM_URLS'],
    follow: 'follow/relay-',
    images: {
      // The source builds the limits' names from a prefix; the compose
      // file spells them out.
      relay: { repo: 'deadhop/relay', prefix: 'v', label: 'deadhop relay', dirs: ['src', 'deploy/compose.yaml'] },
    },
  },
};

export class Problem extends Error {}
/** No release to follow yet (only pre-releases, or none): nothing to do, not a failure. */
export class NoRelease extends Problem {}

/** An app's description in APPS. */
export function appOf(id) {
  const app = APPS[id];
  if (!app) throw new Problem(`${id} is not an app in scripts/release-lib.mjs (APPS)`);
  return app;
}

/** The image kinds an app runs, the leading one first. */
export const imageKinds = (id) => Object.keys(appOf(id).images);

/** Every setting name an app's package or profile may use, by its prefix. */
export const settingNames = (id, text) => new Set([...text.matchAll(new RegExp(`${appOf(id).settings}[A-Z0-9_]+`, 'g'))].map((m) => m[0]));

export function parseImage(ref) {
  const m = IMAGE_REF.exec(ref ?? '');
  if (!m) throw new Problem(`image '${ref}' is not ghcr.io/deadhop/<name>:<tag>@sha256:<64 hex>`);
  return { name: m[1], tag: m[2], digest: m[3] };
}

/** A release file (releases/<app>.json or release.json) of app `id`: checked and returned. */
export function readRelease(file, id) {
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!VERSION.test(r.version ?? '')) throw new Problem(`${file}: version '${r.version}' is not X.Y.Z`);
  if (!Number.isInteger(r.revision) || r.revision < 0) throw new Problem(`${file}: revision must be a whole number`);
  const kinds = imageKinds(id);
  for (const k of kinds) parseImage(r.images?.[k]);
  const extra = Object.keys(r.images ?? {}).filter((k) => !kinds.includes(k));
  if (extra.length) throw new Problem(`${file}: ${id} runs no ${extra.join(', ')} image`);
  if (typeof r.notes !== 'string' || r.notes.trim() === '') throw new Problem(`${file}: notes are empty`);
  return r;
}

export function writeRelease(file, r) {
  fs.writeFileSync(file, JSON.stringify(r, null, 2) + '\n');
}

/** The version each platform shows: Umbrel X.Y.Z or X.Y.Z-patch.N, StartOS X.Y.Z:N. */
export function platformVersion(r, platform) {
  if (platform === 'startos') return `${r.version}:${r.revision}`;
  return r.revision === 0 ? r.version : `${r.version}-patch.${r.revision}`;
}

/** The branch a follow job uses for app `id`, the same in every packaging repository. */
export const followBranch = (id, r) => `${appOf(id).follow}${platformVersion(r, 'umbrel')}`;

/** Whether `branch` is app `id`'s follow branch (another app's prefix may be longer). */
export function isFollowBranch(id, branch) {
  const fit = (a) => branch.startsWith(APPS[a].follow) && /^\d/.test(branch.slice(APPS[a].follow.length));
  return fit(id) && !Object.keys(APPS).some((a) => a !== id && fit(a) && APPS[a].follow.length > appOf(id).follow.length);
}

async function github(pathname) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'deadhop-packaging' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${pathname}`, { headers });
  if (!res.ok) throw new Problem(`GitHub ${pathname}: ${res.status}`);
  return res.json();
}

/**
 * The newest release of an image's repository with that image's tag prefix,
 * and the pinned image its body names (`image: …`). Pre-releases only when
 * asked for, or when `tag` names one exactly.
 */
export async function findRelease(id, kind, { tag = null, pre = false } = {}) {
  const { repo, prefix } = appOf(id).images[kind];
  const releases = tag ? [await github(`/repos/${repo}/releases/tags/${tag}`)] : await github(`/repos/${repo}/releases?per_page=50`);
  const fit = releases.filter((r) => r.tag_name.startsWith(prefix) && /^\d/.test(r.tag_name.slice(prefix.length)) && !r.draft && (pre || tag || !r.prerelease));
  fit.sort((a, b) => compareVersions(b.tag_name.slice(prefix.length), a.tag_name.slice(prefix.length)));
  const r = fit[0];
  if (!r) throw new NoRelease(`no ${kind} release in ${repo} (tags ${prefix}*)`);
  const m = /^image: (\S+)\s*$/m.exec(r.body ?? '');
  if (!m) throw new Problem(`${repo} ${r.tag_name}: the release names no image`);
  parseImage(m[1]);
  return { tag: r.tag_name, version: r.tag_name.slice(prefix.length), image: m[1], url: r.html_url, prerelease: r.prerelease };
}

/** Semver order, pre-releases before their release. */
export function compareVersions(a, b) {
  const split = (v) => {
    const [core, pre] = v.split('-', 2);
    return { core: core.split('.').map(Number), pre: pre ?? null };
  };
  const x = split(a);
  const y = split(b);
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre.localeCompare(y.pre, 'en', { numeric: true });
}

/**
 * The release of app `id` that ships these images (`found`: kind → release),
 * or null when it is the current one. A new version of the leading image
 * starts at revision 0; anything else moves the revision.
 */
export function nextRelease(id, current, found, notes) {
  const kinds = imageKinds(id);
  const images = Object.fromEntries(kinds.map((k) => [k, found[k].image]));
  if (kinds.every((k) => images[k] === current.images[k])) return null;
  const version = found[kinds[0]].version;
  const revision = current.version === version ? current.revision + 1 : 0;
  return { version, revision, images, notes };
}

/** Release notes made from the releases followed. */
export function releaseNotes(id, found) {
  const app = appOf(id);
  return `${imageKinds(id)
    .map((k) => `${app.images[k].label} ${found[k].version} (${found[k].url})`)
    .join(' with ')}.`;
}

/** A pull token for a public ghcr.io repository. */
async function ghcrToken(name) {
  const repo = name.replace(/^ghcr\.io\//, '');
  const res = await fetch(`https://ghcr.io/token?scope=repository:${repo}:pull`);
  if (!res.ok) throw new Problem(`ghcr.io token for ${repo}: ${res.status} (is the package public?)`);
  return (await res.json()).token;
}

/**
 * Check a pinned image on the registry: the tag points at the digest, the
 * digest is the index's own, and it holds linux/amd64 and linux/arm64.
 */
export async function checkImage(ref) {
  const { name, tag, digest } = parseImage(ref);
  const token = await ghcrToken(name);
  const repo = name.replace(/^ghcr\.io\//, '');
  const accept = [
    'application/vnd.oci.image.index.v1+json',
    'application/vnd.docker.distribution.manifest.list.v2+json',
  ].join(', ');
  const get = (reference) => fetch(`https://ghcr.io/v2/${repo}/manifests/${reference}`, { headers: { authorization: `Bearer ${token}`, accept } });
  const byDigest = await get(digest);
  if (!byDigest.ok) throw new Problem(`${ref}: ${byDigest.status} for the digest`);
  const body = Buffer.from(await byDigest.arrayBuffer());
  const actual = `sha256:${createHash('sha256').update(body).digest('hex')}`;
  if (actual !== digest) throw new Problem(`${ref}: the registry sent ${actual}`);
  const index = JSON.parse(body.toString('utf8'));
  const platforms = (index.manifests ?? []).map((m) => `${m.platform?.os}/${m.platform?.architecture}`).sort();
  if (platforms.join(',') !== 'linux/amd64,linux/arm64') throw new Problem(`${ref}: platforms ${platforms.join(',') || 'none'}, want linux/amd64,linux/arm64`);
  const byTag = await get(tag);
  if (!byTag.ok) throw new Problem(`${ref}: ${byTag.status} for the tag`);
  const tagged = byTag.headers.get('docker-content-digest');
  if (tagged !== digest) throw new Problem(`${ref}: the tag ${tag} now points at ${tagged}`);
}

/**
 * The setting names the shipped code of app `id` knows: every word with the
 * app's setting prefix in its images' sources at the released tags. Cloned
 * (shallow) into `cache`.
 */
export function knownSettings(id, release, cache) {
  const app = appOf(id);
  const names = new Set();
  for (const kind of imageKinds(id)) {
    const { repo, prefix, dirs } = app.images[kind];
    const { tag } = parseImage(release.images[kind]);
    const ref = `${prefix}${tag}`;
    const dir = path.join(cache, `${kind}-${ref}`);
    if (!fs.existsSync(dir)) {
      execFileSync('git', ['-c', 'advice.detachedHead=false', 'clone', '--quiet', '--depth', '1', '--branch', ref, `https://github.com/${repo}.git`, dir], { stdio: 'inherit' });
    }
    for (const d of dirs) collect(path.join(dir, d), new RegExp(`${app.settings}[A-Z0-9_]+`, 'g'), names);
  }
  return names;
}

function collect(p, re, names) {
  if (!fs.existsSync(p)) return;
  if (fs.statSync(p).isDirectory()) {
    for (const e of fs.readdirSync(p)) collect(path.join(p, e), re, names);
    return;
  }
  for (const m of fs.readFileSync(p, 'utf8').matchAll(re)) names.add(m[0]);
}

/**
 * The other repository's file on a branch (that branch if it has the file,
 * else main); null when missing. With `wait`, a missing branch is waited for
 * that long: a follow branch's twin is pushed by the other repository's job a
 * little later.
 */
export async function otherFile(repo, file, branch, { wait = 0 } = {}) {
  const get = async (ref) => {
    // The contents API, not raw.githubusercontent.com: that one is cached
    // for minutes, long enough to compare against a stale twin.
    const headers = { accept: 'application/vnd.github.raw+json', 'user-agent': 'deadhop-packaging' };
    if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(`https://api.github.com/repos/${repo}/contents/${file}?ref=${encodeURIComponent(ref)}`, { headers });
    return res.ok ? { ref, text: await res.text() } : null;
  };
  if (branch && branch !== 'main') {
    const end = Date.now() + wait;
    for (;;) {
      const found = await get(branch);
      if (found) return found;
      if (Date.now() >= end) break;
      await new Promise((r) => setTimeout(r, 20_000));
    }
  }
  return get('main');
}

/** What differs between two packaged releases and profiles of app `id`, as lines; empty when they agree. */
export function differences(id, mine, theirs) {
  const out = [];
  if (mine.release.version !== theirs.release.version) out.push(`version: ${mine.release.version} here, ${theirs.release.version} there`);
  if (mine.release.revision !== theirs.release.revision) out.push(`revision: ${mine.release.revision} here, ${theirs.release.revision} there`);
  for (const k of imageKinds(id)) {
    if (mine.release.images[k] !== theirs.release.images?.[k]) out.push(`${k} image: ${mine.release.images[k]} here, ${theirs.release.images?.[k]} there`);
  }
  if (JSON.stringify(mine.profile) !== JSON.stringify(theirs.profile)) out.push('profile: the settings offered differ');
  if (mine.lib !== theirs.lib) out.push('scripts/release-lib.mjs differs');
  return out;
}
