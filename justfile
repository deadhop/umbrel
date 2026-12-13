# deadhop's Umbrel community app store. The gate is `just check` (CI runs it).
# RELEASING.md says when to run each recipe.

set shell := ["bash", "-euo", "pipefail", "-c"]

# Every app: its release file, the files just bump renders, CONVENTIONS.md, the
# images on the registry, the setting names in the released code, Umbrel's linter.
check: deps
    node scripts/umbrel.mjs check

# The same without the network: no registry or released-source checks.
check-offline: deps
    node scripts/umbrel.mjs check --offline

# Follow the newest server and dashboard releases. Options: --server TAG,
# --dashboard TAG, --pre (take pre-releases), --app ID, or a packaging-only
# fix: --revision --notes "what changed".
bump *args: deps
    node scripts/umbrel.mjs bump {{args}}

# Compare each app with its StartOS package: version, revision, images, the
# settings offered, and scripts/release-lib.mjs. --report only warns.
parity *args: deps
    node scripts/umbrel.mjs parity {{args}}

deps:
    @[ -d node_modules ] || npm ci --silent --no-audit --no-fund

# The prose gate CI runs (needs qc: cargo install --locked --git https://github.com/deadhop/qc --tag v0.1.0)
prose:
    qc prose
