/**
 * Content-Security-Policy directives for the app shell (config/shield.ts).
 *
 * Production: scripts run only from this origin or with the per-request nonce
 * (`'@nonce'`, resolved by @adonisjs/shield and exposed to Edge as `cspNonce`; the layout's inline
 * theme script carries it). Styles allow inline because React, Tailwind and GrapesJS set style
 * attributes. Pictures may be data:/blob: (canvas editor); nothing loads from other origins.
 *
 * Development: Vite's React-refresh preamble is an inline script without a nonce, and HMR talks
 * over a websocket, so scripts allow inline (no nonce, which would disable inline) and
 * connect-src allows ws:/wss:.
 */
export function cspDirectives(options: { production: boolean }): Record<string, string[]> {
  const dev = !options.production
  return {
    defaultSrc: [`'self'`],
    scriptSrc: dev ? [`'self'`, `'unsafe-inline'`] : [`'self'`, '@nonce'],
    styleSrc: [`'self'`, `'unsafe-inline'`],
    imgSrc: [`'self'`, 'data:', 'blob:'],
    fontSrc: [`'self'`, 'data:'],
    connectSrc: dev ? [`'self'`, 'ws:', 'wss:'] : [`'self'`],
    frameSrc: [`'self'`, 'blob:'],
    frameAncestors: [`'self'`],
    objectSrc: [`'none'`],
    baseUri: [`'self'`],
    formAction: [`'self'`],
  }
}
