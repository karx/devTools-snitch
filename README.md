# devTools-snitch

A small library that reports **what a page can tell** about three different questions:

| Channel | Question |
|---|---|
| `devtools` | Did a person open DevTools or the debugger in this tab? |
| `cdp` | Is a Chrome DevTools Protocol client interacting with this tab? |
| `movement` | Did the window or viewport move like a docked DevTools panel? |

The result is a **signature object**. It has no `isOpen` and no `opened`. Each channel is one of:

| State | Meaning |
|---|---|
| `detected` | Counting probes fired and the score cleared that channel's threshold. |
| `possible` | Something fired, and it is not enough on its own. The summary says what, and that it is not enough. |
| `quiet` | At least one probe ran, and nothing fired. |
| `unable` | No probe on that channel could run. The reason is in `summary` and in `headline`. |
| `ambiguous` | The only evidence is confounded. A console that renders objects while `navigator.webdriver` is true is this case: the read is real, and it is not a person. |

`headline` is one paragraph a caller can show without interpreting weights. Probes that were not run (`console-timing`, `debugger-timing`, the string-error probe) are named there. Techniques that no longer discriminate are on `retired` and are not executed.

Nothing in the library is sent anywhere. It does not write storage. It does not block keys, cancel the context menu, loop on `debugger`, or navigate away.

## Install

```sh
npm install devtools-snitch
```

The package is ESM and ships `src/` only. The lab, tests, and reports stay in the git repo. npm requires a lowercase name, so the package is `devtools-snitch` while the GitHub repo stays `devTools-snitch`.

```js
import { createDetector } from 'devtools-snitch';

const detector = createDetector({
  onSignature(signature) {
    console.log(signature.headline);
    console.log(signature.outcome.devtools.state, signature.outcome.cdp.state, signature.outcome.movement.state);
  },
});
detector.start();
```

`outcome.movement.signature` is the movement pattern (`gap-grew`, `gap-already-large`, `viewport-shrank`, `none`) plus the pixel figures. It is `null` when movement is `unable` (a phone, or any window too small to have browser chrome to compare).

## What is counted

Measured in headful Chrome 156, docked and undocked, with no CDP client attached (see the kaaroTaken spike this was taken from):

- **Window gap** and **resize jump** feed `movement` only. A dock can move the window without proving someone opened DevTools. A sidebar and a zoom change can imitate a dock; zoom since load is divided out and whatever remains is down-weighted.
- **`Error.name` console getter** feeds `devtools`. One read per `console.debug` is a closed console. A second read is an open console, including an undocked one. Under `navigator.webdriver` the same second read is `ambiguous` and does not count.
- **Keyboard shortcut** (F12, Ctrl+Shift+I/J/C/K/E/M, ⌘⌥I/J/C/K) is intent. Weight 0.25, so the channel stays `possible`. Right-click → Inspect and the browser menu never produce a key.
- **`navigator.webdriver`** and a fixed list of automation globals (`__playwright__binding__`, `$cdc_` / `$wdc_` prefixes, and a handful of Selenium, Phantom, and Nightmare names) feed `cdp`.

Recorded, **not counted**, until a clean-browser lab separates them from an open console:

- `Error.prepareStackTrace` running during `console.debug`.

Off unless you opt in:

- `consoleTiming: true` — prints a table into the console.
- `debuggerProbe: true` — one `debugger` statement in a worker. It can pause that worker and show a banner. It does not loop, and it does not pause the page.
- `stringErrorProbe: true` — throws one uncaught error from `new Function` and records whether the filename was empty. Not counted.

Retired, present on every signature, never executed:

- `Error.stack` getter (V8 stopped calling user getters during inspector preview in May 2025).
- An element's `id` getter (did not fire in Chrome 156).
- A `toString` getter (fired with DevTools closed in Chrome 156).

Thresholds live in `src/version.js` (`devtools` 0.55, `cdp` 0.55, `movement` 0.5). A caller that wants the old "show an overlay" gate compares `outcome.*.score` with those numbers. The library does not make that decision.

## Tests

```sh
npm test                 # pure logic, no browser
node examples/read-signature.mjs
```

## Clean Chrome lab

Playwright and BrowserStack attach a driver, which changes the console and sets `navigator.webdriver`. The human-DevTools cases use plain Chrome, with no debugging port.

```sh
npm run lab:local
# CHROME=/path/to/Chrome npm run lab:local
```

Two cases: DevTools not requested, and `--auto-open-devtools-for-tabs`. The page posts the signature to a local server. A closed run fails if the library claims DevTools or CDP `detected`. The auto-open run fails if both DevTools and movement stay fully quiet. The JSON lands in `reports/`.

## BrowserStack

Remote sessions answer a different question: across browsers and versions, does the library **call the driver out**, and does it avoid claiming a person opened DevTools just because the driver rendered the console?

```sh
npm install
BROWSERSTACK_USERNAME=... BROWSERSTACK_ACCESS_KEY=... npm run lab:browserstack
```

The matrix is `lab/matrix.js` (Chrome latest and latest-1, Edge, Firefox, WebKit). The script bundles the library, connects with `playwright-core` to `wss://cdp.browserstack.com/playwright`, and passes `client.playwrightVersion` from the installed package. A session that errors is stored as `unable`, not dropped.

```sh
npm run report           # folds reports/*.json into reports/latest.json
```

The report's `depth` map is probe → browser and version → status counts. That is the coverage record. A row with `driver: "cdp"` is not evidence about a person. A row with `driver: "none"` is.

## Using it from kaaroTaken

Later. kaaroTaken keeps the Cheater overlay. This package would replace `src/devtools/detect.js` as the thing that decides, and the overlay would read `outcome` instead of a boolean. Do that in the kaaroTaken repo when the lab has a Chrome row you trust.

## Project rules

- A new probe ships as `counts: false` or opt-in until `lab:local` has a row for it. Then bump `REGISTRY_VERSION`.
- A probe that stops discriminating stays in `src/registry.js` with `support: 'dead'`. It is not deleted.
- Re-run the clean Chrome lab on each Chrome stable you care about. The unit tests check the combiner. They cannot prove Chrome still has the side effect.
- No network from the library. The lab scripts talk to localhost or to BrowserStack because that is the lab.
