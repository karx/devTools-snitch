/** Coarse UA parse for the lab report. Edge is checked before Chrome because its UA contains both. */
export function parseUserAgent(ua) {
  const s = String(ua || '');
  if (!s) return { browser: 'unknown', version: null, os: 'unknown' };
  let browser = 'unknown';
  let version = null;
  const edge = s.match(/Edg\/(\d+(?:\.\d+)*)/);
  const firefox = s.match(/Firefox\/(\d+(?:\.\d+)*)/);
  const chrome = s.match(/(?:Chrome|CriOS)\/(\d+(?:\.\d+)*)/);
  const safari = s.match(/Version\/(\d+(?:\.\d+)*).{0,40}Safari\//);
  if (edge) { browser = 'edge'; version = edge[1]; }
  else if (firefox) { browser = 'firefox'; version = firefox[1]; }
  else if (chrome) { browser = 'chrome'; version = chrome[1]; }
  else if (safari) { browser = 'safari'; version = safari[1]; }
  let os = 'unknown';
  if (/Windows NT/.test(s)) os = 'Windows';
  else if (/Android/.test(s)) os = 'Android';
  else if (/iPhone|iPad/.test(s)) os = 'iOS';
  else if (/Mac OS X/.test(s)) os = 'macOS';
  else if (/Linux/.test(s)) os = 'Linux';
  return { browser, version, os };
}

const emptyEnv = (reason) => ({
  surface: 'unable',
  reason,
  userAgent: '',
  browser: 'unknown',
  version: null,
  os: 'unknown',
  webdriver: null,
  touch: null,
  maxTouchPoints: null,
  outerW: null,
  outerH: null,
  innerW: null,
  innerH: null,
  dpr: null,
  language: null,
});

export function readEnv({ window: win = globalThis.window, navigator: nav = globalThis.navigator } = {}) {
  if (!win || !nav) return emptyEnv('No window or navigator, so the browser surface could not be read.');
  let touch = false;
  try {
    touch = (nav.maxTouchPoints > 0) && !!win.matchMedia?.('(pointer: coarse)')?.matches;
  } catch {
    touch = false;
  }
  const parsed = parseUserAgent(nav.userAgent);
  return {
    surface: 'browser',
    reason: null,
    userAgent: nav.userAgent || '',
    ...parsed,
    webdriver: nav.webdriver === true ? true : nav.webdriver == null ? null : false,
    touch,
    maxTouchPoints: nav.maxTouchPoints ?? null,
    outerW: win.outerWidth ?? null,
    outerH: win.outerHeight ?? null,
    innerW: win.innerWidth ?? null,
    innerH: win.innerHeight ?? null,
    dpr: win.devicePixelRatio || 1,
    language: nav.language || null,
  };
}

/** Measurement bag the movement probes expect, from a live window or an override. */
export function readWindow(win = globalThis.window, nav = globalThis.navigator) {
  if (!win) return { error: 'No window to measure.' };
  let touch = false;
  try {
    touch = (nav?.maxTouchPoints > 0) && !!win.matchMedia?.('(pointer: coarse)')?.matches;
  } catch {
    touch = false;
  }
  return {
    outerW: win.outerWidth,
    outerH: win.outerHeight,
    innerW: win.innerWidth,
    innerH: win.innerHeight,
    dpr: win.devicePixelRatio || 1,
    touch,
  };
}
