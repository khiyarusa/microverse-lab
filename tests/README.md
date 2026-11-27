# Development tests

These scripts are **not** runtime dependencies. They verify the standalone artifact with Playwright.

```bash
# 1. serve the project (storage tests need an HTTP origin)
cd microverse-lab
python3 -m http.server 8765

# 2. in another terminal
npm i -D playwright
npx playwright install chromium

APP_URL=http://127.0.0.1:8765/microverse-lab.html node tests/qa-smoke.cjs
APP_URL=http://127.0.0.1:8765/microverse-lab.html node tests/qa-ui.cjs
```

If Playwright is installed elsewhere:

```bash
PLAYWRIGHT_MODULE=/path/to/playwright APP_URL=... node tests/qa-smoke.cjs
```

The scripts exit with code 1 when any check fails. They cover:

- coincident, variable-radius and swept particle collisions
- momentum and gravity merge invariants
- field-atlas rebuild and camera zoom
- audio graph, all event names and non-zero analyser output
- version-1 storage compatibility and corrupt-backup fallback
- presets, save/export/import, corrupt import, pointer create/drag/erase
- 320px overflow and mobile pinch

They do **not** prove real-device FPS, thermal behaviour or subjective audio mix quality.
