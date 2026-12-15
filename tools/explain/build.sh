#!/bin/sh
# Builds tools/explain/dist/explain.html: one self-contained page that runs the real engine. Never part of the website.
set -e
cd "$(dirname "$0")"
mkdir -p dist
npx --yes esbuild ui.js --bundle --minify --format=iife --target=es2020 --outfile=dist/bundle.js --log-level=warning
python3 - <<'PY'
t = open('template.html').read()
b = open('dist/bundle.js').read().replace('</script', '<\\/script')
open('dist/explain.html', 'w').write(t.replace('/*BUNDLE*/', b))
PY
ls -l dist/explain.html
