import { lookup as dnsLookup } from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import { isIP, type LookupFunction } from 'node:net';
import ipaddr from 'ipaddr.js';

export type NetworkErrorCode = 'INVALID_URL' | 'SSRF_BLOCKED' | 'DNS_FAILED';

export class NetworkError extends Error {
  constructor(public readonly code: NetworkErrorCode, message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

export type AddressResolver = (hostname: string) => Promise<LookupAddress[]>;

export interface ResolveTargetOptions {
  /** Only the local CLI and controlled integration tests may enable this option. */
  allowLocal?: boolean;
  lookup?: AddressResolver;
  dnsTimeoutMs?: number;
}

export interface ResolvedTarget {
  url: URL;
  addresses: LookupAddress[];
}

const localHostSuffixes = ['localhost', 'local', 'internal', 'lan', 'home', 'home.arpa'];
const localRanges = new Set(['private', 'loopback', 'linkLocal', 'uniqueLocal']);
// URL parsers silently strip some control characters, so reject them before parsing.
// eslint-disable-next-line no-control-regex
const forbiddenUrlCharacters = /[\u0000-\u0020\u007f\\]/u;

/** Preserve path case, query order and repeated query keys when identifying a site. */
export function normalizeUrl(input: string): string {
  if (typeof input !== 'string' || input.length > 4096) {
    throw new NetworkError('INVALID_URL', 'Informe uma URL HTTP ou HTTPS válida.');
  }
  const source = input.trim();
  if (forbiddenUrlCharacters.test(source) || !/^https?:\/\//iu.test(source)) {
    throw new NetworkError('INVALID_URL', 'Informe uma URL HTTP ou HTTPS válida.');
  }
  let url: URL;
  try {
    url = new URL(source);
  } catch {
    throw new NetworkError('INVALID_URL', 'Informe uma URL HTTP ou HTTPS válida.');
  }
  const authority = source.slice(source.indexOf('//') + 2).split(/[/?#]/u, 1)[0];
  if (url.username || url.password || authority?.includes('@')) {
    throw new NetworkError('INVALID_URL', 'URLs com credenciais não são aceitas.');
  }
  if (!url.hostname || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
    throw new NetworkError('INVALID_URL', 'Informe uma URL HTTP ou HTTPS válida.');
  }
  url.hostname = url.hostname.replace(/\.+$/u, '');
  url.hash = '';
  return url.href;
}

function hostnameOf(url: URL): string {
  return url.hostname.replace(/^\[|\]$/gu, '').toLowerCase();
}

function isLocalHostname(hostname: string): boolean {
  return !hostname.includes('.') || localHostSuffixes.some(
    (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`),
  );
}

/** IPv4-mapped IPv6 is evaluated as its embedded IPv4 address. */
export function isAllowedAddress(address: string, allowLocal = false): boolean {
  if (address.includes('%') || !isIP(address)) return false;
  const parsed = ipaddr.process(address);
  const range = parsed.range();
  if (allowLocal && localRanges.has(range)) return true;
  if (range !== 'unicast') return false;
  return parsed.kind() === 'ipv4' || parsed.match(ipaddr.IPv6.parse('2000::'), 3);
}

const systemLookup: AddressResolver = (hostname) => dnsLookup(hostname, { all: true, verbatim: true });

async function lookupWithTimeout(
  hostname: string,
  resolver: AddressResolver,
  timeoutMs: number,
): Promise<LookupAddress[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      resolver(hostname),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('DNS timeout')), timeoutMs);
      }),
    ]);
  } catch {
    throw new NetworkError('DNS_FAILED', 'Não foi possível resolver o destino.');
  } finally {
    clearTimeout(timer);
  }
}

/** Validate every answer before selecting an address for the transport. */
export async function resolveTarget(
  input: string,
  options: ResolveTargetOptions = {},
): Promise<ResolvedTarget> {
  const url = new URL(normalizeUrl(input));
  const hostname = hostnameOf(url);
  const family = isIP(hostname);
  if (!family && !options.allowLocal && isLocalHostname(hostname)) {
    throw new NetworkError('SSRF_BLOCKED', 'Este destino está bloqueado para auditoria pela web.');
  }
  const timeoutMs = options.dnsTimeoutMs ?? 5000;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 12000) {
    throw new RangeError('dnsTimeoutMs must be between 1 and 12000.');
  }
  const addresses = family
    ? [{ address: hostname, family }]
    : await lookupWithTimeout(hostname, options.lookup ?? systemLookup, timeoutMs);
  if (!addresses.length) {
    throw new NetworkError('DNS_FAILED', 'Não foi possível resolver o destino.');
  }
  for (const answer of addresses) {
    if (isIP(answer.address) !== answer.family || !isAllowedAddress(answer.address, options.allowLocal)) {
      throw new NetworkError('SSRF_BLOCKED', 'Este destino está bloqueado para auditoria pela web.');
    }
  }
  return { url, addresses: addresses.map(({ address, family: answerFamily }) => ({ address, family: answerFamily })) };
}

/** Every redirect is a new trust boundary, including relative and scheme-relative locations. */
export function resolveRedirect(
  previous: URL,
  location: string,
  options: ResolveTargetOptions = {},
): Promise<ResolvedTarget> {
  let destination: URL;
  try {
    if (forbiddenUrlCharacters.test(location)) throw new Error('Invalid redirect');
    const authority = /^(?:[a-z][a-z\d+.-]*:)?\/\/([^/?#]*)/iu.exec(location)?.[1];
    if (authority?.includes('@')) throw new Error('Redirect credentials');
    destination = new URL(location, previous);
  } catch {
    return Promise.reject(new NetworkError('INVALID_URL', 'O redirecionamento contém uma URL inválida.'));
  }
  return resolveTarget(destination.href, options);
}

/**
 * Use this lookup on the actual Node HTTP(S) request, preserving hostname/Host/TLS SNI.
 * It never performs a second DNS lookup. Disable automatic redirects and validate each hop.
 * Playwright route.continue() alone cannot provide this pinning guarantee. The worker must
 * use a pinned egress proxy/transport for every request and block service workers/WebSockets.
 */
export function createPinnedLookup(target: ResolvedTarget): LookupFunction {
  const expectedHostname = hostnameOf(target.url);
  const addresses = target.addresses.map((answer) => ({ ...answer }));
  return (hostname, options, callback) => {
    const actualHostname = hostname.replace(/^\[|\]$/gu, '').replace(/\.+$/u, '').toLowerCase();
    const family = typeof options.family === 'string' ? Number(options.family.replace('IPv', '')) : options.family;
    const available = addresses.filter((answer) => !family || answer.family === family);
    const first = available[0];
    if (actualHostname !== expectedHostname || !first) {
      const error = new Error('O destino da conexão não corresponde ao destino validado.') as NodeJS.ErrnoException;
      error.code = 'EACCES';
      queueMicrotask(() => callback(error, '', 0));
      return;
    }
    queueMicrotask(() => {
      if (options.all) callback(null, available.map((answer) => ({ ...answer })));
      else callback(null, first.address, first.family);
    });
  };
}
