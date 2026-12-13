// Applies the request security gates (Host allowlist, Origin policy, CORS) and the CSP report route to an express app.
// Kept out of index.ts so the wiring can be tested without starting the whole server.
import express, { type Express } from 'express';
import cors from 'cors';
import { CSP_REPORT_PATH } from '../../contracts/csp.js';
import { ALLOW_ANY_HOST, buildAllowedHosts, isAllowedHost, isAllowedOrigin, originRejection, parseCorsOrigins } from './originPolicy.js';

export interface SecurityGateOptions {
  serverHost?: string;
  corsOrigins?: string;
  allowedHosts?: string;
}

/** One log line per distinct refused Host or Origin value, capped so a scanner can't flood
 *  the log. Without this a proxy that rewrites Host (Colab, some tunnels) leaves nothing in
 *  the server log to explain the browser's 403. */
const seenRefusals = new Set<string>();
function logRefusal(kind: 'Host' | 'Origin', value: string | undefined, hint: string): void {
  const v = String(value ?? '').replace(/[^\x20-\x7e]/g, '?').slice(0, 200);
  const key = `${kind}:${v}`;
  if (seenRefusals.has(key) || seenRefusals.size >= 50) return;
  seenRefusals.add(key);
  console.warn(`[Security] Refused request: ${kind} "${v}" is not allowed. ${hint}`);
}

export function applySecurityGates(app: Express, opts: SecurityGateOptions = {}): void {
  const corsOrigins = parseCorsOrigins(opts.corsOrigins);
  const allowedHosts = buildAllowedHosts(opts.serverHost, corsOrigins, opts.allowedHosts);
  if (allowedHosts.has(ALLOW_ANY_HOST)) {
    console.warn('[Security] ALLOWED_HOSTS=* : the Host allowlist (DNS rebinding guard) is off. Only use this behind an authenticating reverse proxy.');
  }
  // Host allowlist first: refuses DNS rebinding before anything else runs.
  app.use((req, res, next) => {
    if (!isAllowedHost(req.get('host'), allowedHosts)) {
      logRefusal('Host', req.get('host'), 'Add it to ALLOWED_HOSTS (or the origin to CORS_ORIGINS) and restart.');
      res.status(403).json({ error: 'Host not allowed' }); return;
    }
    next();
  });
  app.use((req, res, next) => {
    const status = originRejection(req.method, req.path, req.get('origin'), corsOrigins, req.get('host'));
    if (status) {
      logRefusal('Origin', req.get('origin'), 'Add it to CORS_ORIGINS and restart.');
      res.status(status).json({ error: 'Origin not allowed' }); return;
    }
    next();
  });
  app.use(cors((req, cb) => {
    cb(null, { origin: isAllowedOrigin(req.headers.origin, corsOrigins, req.headers.host) });
  }));
  // CSP violation reports (csp.ts): browsers POST them as application/csp-report.
  app.post(CSP_REPORT_PATH, express.json({ type: ['application/csp-report', 'application/json'], limit: '64kb' }), (req, res) => {
    logCspReport(req.body);
    res.status(204).end();
  });
}

// Report fields come from the browser: anything on the page can POST one. Keep each
// field short and printable, and drop URL queries and fragments, which can carry
// tokens or user text.
const MAX_FIELD = 200;
function reportField(v: unknown, isUrl = false): string {
  let s = typeof v === 'string' || typeof v === 'number' ? String(v) : '';
  if (isUrl) s = s.split(/[?#]/, 1)[0];
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '?');
  return s.length > MAX_FIELD ? s.slice(0, MAX_FIELD) + '...' : s;
}

/** One console line per distinct violation (directive, blocked URI, source); capped so a loop can't flood the log. */
const seenCsp = new Set<string>();
export function logCspReport(body: unknown): string | null {
  const r = (body as { 'csp-report'?: Record<string, unknown> } | null)?.['csp-report'];
  if (!r || typeof r !== 'object') return null;
  const source = reportField(r['source-file'], true);
  const where = source ? ` at ${source}:${reportField(r['line-number']) || '?'}` : '';
  const directive = reportField(r['effective-directive'] ?? r['violated-directive']).split(' ')[0];
  const line = `[CSP] ${reportField(r['disposition']) || 'report'} ${directive} ${reportField(r['blocked-uri'], true) || '(inline)'} on ${reportField(r['document-uri'], true)}${where}`;
  if (seenCsp.has(line) || seenCsp.size >= 500) return null;
  seenCsp.add(line);
  console.warn(line);
  return line;
}
