/**
 * Every probe the library knows about, including ones that must not be run.
 * Dead rows stay here so a later Chrome change is not "fixed" by copying an
 * old blog post back in. `counts` means the probe may move a channel score.
 * `support: 'unconfirmed'` is recorded on the signature and does not move a score
 * until a clean-browser lab row says it discriminates.
 */
export const REGISTRY = [
  {
    id: 'window-delta',
    channel: 'movement',
    counts: true,
    support: 'chrome-156',
    label: 'Window size delta',
    detail: 'outer minus inner, compared with the gap at page load, zoom divided out.',
  },
  {
    id: 'resize-jump',
    channel: 'movement',
    counts: true,
    support: 'chrome-156',
    label: 'Viewport shrank, window did not',
    detail: 'What docking a panel does. A window drag resets it.',
  },
  {
    id: 'console-getter',
    channel: 'devtools',
    counts: true,
    support: 'chrome-156',
    label: 'Console read a getter twice',
    detail: 'Error.name on an object passed to console.debug. A closed console reads it once per call. Measured in Chrome 156, including undocked DevTools. Marked ambiguous when navigator.webdriver is true.',
  },
  {
    id: 'shortcut',
    channel: 'devtools',
    counts: true,
    support: 'chrome-156',
    label: 'DevTools keyboard shortcut',
    detail: 'F12, Ctrl+Shift+I/J/C/K/E/M, or ⌘⌥I/J/C/K. Intent only. Inspect and the browser menu never produce a key event. Weight 0.25, so on its own the channel stays possible.',
  },
  {
    id: 'console-timing',
    channel: 'devtools',
    counts: true,
    support: 'opt-in',
    label: 'console.table render time',
    detail: 'Off unless consoleTiming: true. It prints a table into an open console.',
  },
  {
    id: 'debugger-timing',
    channel: 'devtools',
    counts: true,
    support: 'opt-in',
    label: 'Debugger pause in a worker',
    detail: 'Off unless debuggerProbe: true. A worker hits `debugger` once. With breakpoints on, that worker pauses and DevTools shows a banner. The page thread is not paused. There is no loop.',
  },
  {
    id: 'webdriver',
    channel: 'cdp',
    counts: true,
    support: 'spec',
    label: 'navigator.webdriver',
    detail: 'True when the browser says it is being driven. Playwright, Puppeteer, Selenium, and BrowserStack Automate set this in a normal session.',
  },
  {
    id: 'automation-bindings',
    channel: 'cdp',
    counts: true,
    support: 'known-globals',
    label: 'Known automation globals',
    detail: 'A fixed list of own-property names left by ChromeDriver, Playwright, Selenium, Phantom, and Nightmare, plus own keys prefixed $cdc_ or $wdc_. Absence is quiet, not proof of a human.',
  },
  {
    id: 'prepare-stack',
    channel: 'cdp',
    counts: false,
    support: 'unconfirmed',
    label: 'Error.prepareStackTrace ran while logging',
    detail: 'Public write-ups (2026) say a CDP Runtime.enable session formats the stack and a closed browser does not. An open DevTools console may do the same. Recorded, not counted, until a clean-Chrome lab row separates those cases.',
  },
  {
    id: 'string-error-url',
    channel: 'cdp',
    counts: false,
    support: 'opt-in',
    label: 'Uncaught string-compiled error source URL',
    detail: 'Off unless stringErrorProbe: true. Throws one uncaught error from new Function and reads the filename on the error event. Write-ups treat an empty filename as Runtime.enable. Not counted, because it is unconfirmed and it throws.',
  },
  {
    id: 'error-stack-getter',
    channel: 'devtools',
    counts: false,
    support: 'dead',
    retired: 'V8, May 2025 (inspector preview stopped calling user getters on Error.stack). Still dead in the Chrome 156 lab.',
    label: 'Error.stack getter',
    detail: 'Retired. Not executed.',
  },
  {
    id: 'element-id-getter',
    channel: 'devtools',
    counts: false,
    support: 'dead',
    retired: 'Did not fire with the console open in Chrome 156.',
    label: 'Element id getter',
    detail: 'Retired. Not executed.',
  },
  {
    id: 'tostring-getter',
    channel: 'devtools',
    counts: false,
    support: 'dead',
    retired: 'Fired with DevTools closed in Chrome 156, so it does not discriminate.',
    label: 'toString getter logged to the console',
    detail: 'Retired. Not executed.',
  },
];

export const QUESTIONS = {
  devtools: 'Did a person open DevTools or the debugger in this tab?',
  cdp: 'Is a Chrome DevTools Protocol client interacting with this tab?',
  movement: 'Did the window or viewport move like a docked DevTools panel?',
};

export function registryEntry(id) {
  return REGISTRY.find((row) => row.id === id);
}
