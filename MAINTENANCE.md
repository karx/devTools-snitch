# Maintenance

The side effects rot on their own schedule. The registry is the product; the scores are only as good as the last lab row.

## When Chrome ships

1. `npm test` — the combiner and the wording.
2. `npm run lab:local` on that Chrome. Read the two headlines. A closed window that comes back `devtools: detected` or `cdp: detected` is a false positive: down-weight or reclassify the probe, and add a unit test with the measurements the lab printed.
3. If a probe that used to fire stays `quiet` with DevTools open (try docked and undocked), set `support: 'dead'` and `counts: false` in `src/registry.js`, stop executing it, and keep the row. Bump `REGISTRY_VERSION` in `src/version.js`.
4. Append the report under `reports/` and, when you publish numbers, commit the summary you are willing to stand behind.

`npm run lab:browserstack` is the cross-browser pass. It always has a driver. Grade those rows with `expectDriverSession`: CDP should be `detected`, and `console-getter` must not be `fired`. A Firefox or Safari row that says `unable` is a successful callout, not a failed port, until a clean lab on that browser says otherwise.

## Adding a probe

1. Add a row to `REGISTRY` with `counts: false` and `support: 'unconfirmed'` or `'opt-in'`.
2. Add a pure classifier that returns a row (`status`, `reason`, `detail`, `measure`). Test the quiet, fired, and unable inputs.
3. Wire it in `createDetector`. If it can pause the user, print into the console, or throw, default it off and put a short reason on the `off` row so the headline names it.
4. Run `lab:local`. Only then set `counts: true` and bump `REGISTRY_VERSION`.

Do not bring back `error-stack-getter`, `element-id-getter`, or `tostring-getter` because an old article still shows them.

## What this project will not grow

Blocking F12, cancelling right-click, a `debugger` loop, blanking the page, or a boolean `isOpen` export. Those hide the uncertainty this object exists to show.
