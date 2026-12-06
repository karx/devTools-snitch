/**
 * BrowserStack Playwright grid. `driver` is always cdp: these sessions tell us
 * whether the library calls a driver out. They do not open a human DevTools window.
 * Names follow https://www.browserstack.com/docs/automate/playwright/playwright-capabilities
 */
export const matrix = [
  { browser: 'chrome', browser_version: 'latest', os: 'Windows', os_version: '11' },
  { browser: 'chrome', browser_version: 'latest-1', os: 'Windows', os_version: '11' },
  { browser: 'chrome', browser_version: 'latest', os: 'OS X', os_version: 'Sequoia' },
  { browser: 'edge', browser_version: 'latest', os: 'Windows', os_version: '11' },
  { browser: 'playwright-firefox', browser_version: 'latest', os: 'Windows', os_version: '11' },
  { browser: 'playwright-webkit', browser_version: 'latest', os: 'OS X', os_version: 'Sequoia' },
];
