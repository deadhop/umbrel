#!/usr/bin/env node
// deadhop's Umbrel community app store: bump, check and parity.
//
//   node scripts/umbrel.mjs bump [--app A] [--<image> TAG …] [--pre] [--revision --notes TEXT]
//
// --<image> names a release tag for one of the app's images (scripts/release-lib.mjs,
// APPS): --server and --dashboard for deadhop-payments, --node for deadhop-lnaddr, --relay for deadhop-relay.
//   node scripts/umbrel.mjs check [--offline]
//   node scripts/umbrel.mjs parity [--report]
//
// The justfile names each one; RELEASING.md says when to use which.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import YAML from 'yaml';
import {
  NoRelease,
  Problem,
  appOf,
  checkImage,
  differences,
  findRelease,
  followBranch,
  imageKinds,
  isFollowBranch,
  knownSettings,
  nextRelease,
  otherFile,
  parseImage,
  platformVersion,
  readRelease,
  releaseNotes,
  settingNames,
  writeRelease,
} from './release-lib.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const STORE_ID = 'deadhop';
/** Umbrel's own apps a deadhop app may depend on. */
const UMBREL_APPS = ['bitcoin', 'electrs', 'lightning'];
/**
 * Mounts outside ${APP_DATA_DIR}/data/ an app may have, read-only, by app
 * (CONVENTIONS.md): lnaddr reads LND's invoice macaroon and TLS certificate.
 */
const OTHER_MOUNTS = {
  'deadhop-lnaddr': ['${APP_LIGHTNING_NODE_DATA_DIR}:/lnd:ro'],
};
/** Linter warnings CONVENTIONS.md explains: the hardening every service has on purpose. */
const ACCEPTED_WARNINGS = ['access.security_opt'];

const rel = (...p) => path.join(ROOT, ...p);
const read = (...p) => fs.readFileSync(rel(...p), 'utf8');

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) out._.push(a);
    else if (['--pre', '--revision', '--offline', '--report'].includes(a)) out[a.slice(2)] = true;
    else out[a.slice(2)] = argv[++i];
  }
  return out;
}

/** Every app in the store: the directories holding an umbrel-app.yml. */
function apps() {
  return fs
    .readdirSync(ROOT, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(rel(e.name, 'umbrel-app.yml')))
    .map((e) => e.name)
    .sort();
}

// ---- Rendering: only `just bump` writes these lines ----

function render(app, release) {
  let compose = read(app, 'docker-compose.yml');
  for (const kind of imageKinds(app)) {
    const want = release.images[kind];
    const { name } = parseImage(want);
    const re = new RegExp(`^(\\s+image: )${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}:\\S+$`, 'gm');
    if (!re.test(compose)) throw new Problem(`${app}/docker-compose.yml: no image line for ${name}`);
    compose = compose.replace(re, `$1${want}`);
  }
  fs.writeFileSync(rel(app, 'docker-compose.yml'), compose);

  let manifest = read(app, 'umbrel-app.yml');
  manifest = manifest.replace(/^version: .*$/m, `version: "${platformVersion(release, 'umbrel')}"`);
  manifest = manifest.replace(/^releaseNotes: >-\n(?: {2}.*\n|\n)*/m, `releaseNotes: >-\n${fold(release.notes)}\n`);
  fs.writeFileSync(rel(app, 'umbrel-app.yml'), manifest);
}

/** Text as a folded YAML block body, two spaces in. */
const fold = (text) =>
  text
    .trim()
    .split(/\n\s*\n/)
    .map((para) => `  ${para.replace(/\s*\n\s*/g, ' ')}`)
    .join('\n\n\n');

// ---- bump ----

async function bump(o) {
  const targets = o.app ? [o.app] : apps();
  for (const app of targets) {
    const file = rel('releases', `${app}.json`);
    const current = readRelease(file, app);
    let next;
    if (o.revision) {
      if (!o.notes) throw new Problem('--revision needs --notes: what changed in the packaging');
      next = { ...current, revision: current.revision + 1, notes: o.notes };
    } else {
      const found = {};
      try {
        for (const kind of imageKinds(app)) found[kind] = await findRelease(app, kind, { tag: o[kind] ?? null, pre: !!o.pre });
      } catch (e) {
        if (!(e instanceof NoRelease)) throw e;
        console.log(`${app}: nothing to follow: ${e.message}`);
        continue;
      }
      next = nextRelease(app, current, found, o.notes ?? releaseNotes(app, found));
    }
    if (!next) {
      console.log(`${app}: up to date (${platformVersion(current, 'umbrel')})`);
      continue;
    }
    writeRelease(file, next);
    render(app, next);
    console.log(`${app}: ${platformVersion(current, 'umbrel')} → ${platformVersion(next, 'umbrel')}`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `branch=${followBranch(app, next)}\nversion=${platformVersion(next, 'umbrel')}\n`);
  }
}

// ---- check ----

async function check(o) {
  const problems = [];
  const fail = (where, text) => problems.push(`${where}: ${text}`);

  const store = YAML.parse(read('umbrel-app-store.yml'));
  if (store?.id !== STORE_ID) fail('umbrel-app-store.yml', `id must be ${STORE_ID}`);

  for (const app of apps()) {
    const where = (f) => `${app}/${f}`;
    if (!app.startsWith(`${STORE_ID}-`)) fail(app, `app ids start with ${STORE_ID}- (umbrelOS hides any other)`);
    let release;
    try {
      release = readRelease(rel('releases', `${app}.json`), app);
    } catch (e) {
      fail(`releases/${app}.json`, e.message);
      continue;
    }
    if (release.version === '0.0.0') fail(`releases/${app}.json`, 'not released yet: run just bump');
    const profile = JSON.parse(read('profile', `${app}.json`));
    const manifest = YAML.parse(read(app, 'umbrel-app.yml'));
    const compose = YAML.parse(read(app, 'docker-compose.yml'));

    // What just bump renders.
    if (manifest.id !== app) fail(where('umbrel-app.yml'), `id must be ${app}`);
    if (manifest.version !== platformVersion(release, 'umbrel')) fail(where('umbrel-app.yml'), `version is ${manifest.version}, the release says ${platformVersion(release, 'umbrel')}: run just bump`);
    if (normal(manifest.releaseNotes) !== normal(release.notes)) fail(where('umbrel-app.yml'), 'releaseNotes differ from the release notes: run just bump');
    // Every service that runs one of the app's images runs the released one.
    for (const kind of imageKinds(app)) {
      const { name } = parseImage(release.images[kind]);
      const services = Object.entries(compose.services ?? {}).filter(([, s]) => (s.image ?? '').startsWith(`${name}:`));
      if (!services.length) fail(where('docker-compose.yml'), `no service runs ${name}`);
      for (const [service, s] of services) {
        if (s.image !== release.images[kind]) fail(where('docker-compose.yml'), `${service} image is ${s.image}, the release says ${release.images[kind]}: run just bump`);
      }
    }

    // CONVENTIONS.md, for every service but app_proxy.
    for (const [name, s] of Object.entries(compose.services ?? {})) {
      if (name === 'app_proxy') continue;
      const at = `${where('docker-compose.yml')} ${name}`;
      if (s.user !== '1000:1000') fail(at, 'user: "1000:1000"');
      if (s.restart !== 'on-failure') fail(at, 'restart: on-failure');
      if (s.read_only !== true) fail(at, 'read_only: true');
      if (!(s.cap_drop ?? []).includes('ALL')) fail(at, 'cap_drop: [ALL]');
      if (!(s.security_opt ?? []).includes('no-new-privileges:true')) fail(at, 'security_opt: ["no-new-privileges:true"]');
      if (!s.mem_limit) fail(at, 'mem_limit');
      if (!s.pids_limit) fail(at, 'pids_limit');
      for (const k of ['ports', 'build', 'network_mode', 'privileged', 'cap_add', 'devices', 'pid']) if (k in s) fail(at, `no ${k}`);
      for (const v of s.volumes ?? []) {
        if (typeof v === 'string' && (OTHER_MOUNTS[app] ?? []).includes(v)) continue;
        if (typeof v !== 'string' || !v.startsWith('${APP_DATA_DIR}/data/')) fail(at, `volume ${JSON.stringify(v)}: bind mounts under \${APP_DATA_DIR}/data/ only`);
      }
      for (const k of Object.keys(s.environment ?? {})) {
        if (profile.settings.some((x) => x.name === k) && !profile.settings.find((x) => x.name === k).default)
          fail(at, `${k} is a user setting: leave it out of compose (umbrelOS adds the value entered)`);
      }
    }

    // The settings offered are the profile's, in its order.
    const offered = (manifest.environment ?? []).map((e) => ({ name: e.name, services: e.services, options: e.options, default: e.default, note: e.note }));
    const want = profile.settings.map((s) => ({ name: s.name, services: s.services, options: s.options, default: s.default, note: s.note }));
    if (JSON.stringify(offered) !== JSON.stringify(want)) fail(where('umbrel-app.yml'), `environment: must list profile/${app}.json's settings, in order, with the same services, options, default and note`);
    for (const s of profile.settings) {
      if (s.default === undefined) continue;
      for (const service of s.services) {
        if (compose.services?.[service]?.environment?.[s.name] !== s.default) fail(where('docker-compose.yml'), `${service} sets ${s.name} to the profile default`);
      }
    }
    for (const k of appOf(app).fixed) if (!Object.values(compose.services ?? {}).some((s) => s.environment && k in s.environment)) fail(where('docker-compose.yml'), `sets ${k}`);

    if (!o.offline) {
      const used = settingNames(app, read(app, 'docker-compose.yml'));
      for (const s of profile.settings) used.add(s.name);
      try {
        const known = knownSettings(app, release, rel('.cache'));
        for (const k of [...used].sort()) if (!known.has(k)) fail(app, `${k} is not a setting of the released code`);
      } catch (e) {
        fail(app, `reading the released sources: ${e.message}`);
      }
      for (const kind of imageKinds(app)) {
        try {
          await checkImage(release.images[kind]);
        } catch (e) {
          fail(app, e.message);
        }
      }
    }
  }

  // Umbrel's own linter, as Umbrel runs it on its App Store. It only knows
  // the apps in its own repository, so a dependency on one of Umbrel's apps
  // (electrs, bitcoin) is the one error it is wrong about here.
  let report;
  try {
    report = execFileSync(process.execPath, [rel('vendor/umbrel-lint/lint-apps.mjs'), '--format', 'json', ...apps()], { encoding: 'utf8', env: { ...process.env, UMBREL_APP_LINT_ROOT: ROOT } });
  } catch (e) {
    report = e.stdout;
  }
  for (const i of JSON.parse(report).issues) {
    const dep = /^Unknown dependency app `([a-z0-9-]+)`\.$/.exec(i.message)?.[1];
    if (i.rule === 'manifest.dependencies' && UMBREL_APPS.includes(dep)) continue;
    const line = `umbrel lint ${i.rule} ${i.file}${i.line ? `:${i.line}` : ''}: ${i.message}`;
    if (i.severity === 'error') fail('umbrel lint', line);
    else if (!ACCEPTED_WARNINGS.includes(i.rule)) console.warn(`! ${line}`);
  }

  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`);
    throw new Problem(`${problems.length} problem(s)`);
  }
  console.log(`✓ ${apps().join(', ')}${o.offline ? ' (offline: images and setting names not checked)' : ''}`);
}

const normal = (t) => (t ?? '').replace(/\s+/g, ' ').trim();

// ---- parity ----

function gitBranch() {
  if (process.env.GITHUB_HEAD_REF) return process.env.GITHUB_HEAD_REF;
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return 'main';
  }
}

async function parity(o) {
  const branch = gitBranch();
  const out = [];
  for (const app of apps()) {
    const repo = `deadhop/${app}-startos`;
    const files = await Promise.all(['release.json', 'profile.json', 'scripts/release-lib.mjs'].map((f) => otherFile(repo, f, branch, { wait: isFollowBranch(app, branch) ? 10 * 60_000 : 0 })));
    if (files.some((f) => f === null)) {
      out.push(`${app}: ${repo} has no release.json, profile.json or scripts/release-lib.mjs on ${branch} or main`);
      continue;
    }
    const mine = { release: readRelease(rel('releases', `${app}.json`), app), profile: JSON.parse(read('profile', `${app}.json`)), lib: read('scripts', 'release-lib.mjs') };
    const theirs = { release: JSON.parse(files[0].text), profile: JSON.parse(files[1].text), lib: files[2].text };
    const diff = differences(app, mine, theirs);
    if (diff.length) out.push(...diff.map((d) => `${app} vs ${repo}@${files[0].ref}: ${d}`));
    else console.log(`✓ ${app} matches ${repo}@${files[0].ref} (${platformVersion(mine.release, 'umbrel')})`);
  }
  if (!out.length) return;
  for (const line of out) console.error(o.report ? `::warning::${line}` : `✗ ${line}`);
  if (!o.report) throw new Problem('Umbrel and StartOS differ: bump the other one too (RELEASING.md)');
}

// ---- main ----

const o = args(process.argv.slice(2));
const commands = { bump, check, parity };
const command = commands[o._[0]];
if (!command) {
  console.error('usage: umbrel.mjs bump|check|parity [options] (see the top of this file)');
  process.exit(2);
}
try {
  await command(o);
} catch (e) {
  if (!(e instanceof Problem)) throw e;
  console.error(e.message);
  process.exit(1);
}
