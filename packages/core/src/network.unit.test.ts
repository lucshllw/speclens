import { createServer, request } from 'node:http';
import type { AddressInfo, LookupFunction } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import {
  createPinnedLookup,
  isAllowedAddress,
  NetworkError,
  normalizeUrl,
  resolveRedirect,
  resolveTarget,
} from './network.js';

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

describe('URL normalization', () => {
  it('normalizes protocol, host, default port and fragment while preserving query semantics', () => {
    expect(normalizeUrl(' HTTPS://EXAMPLE.COM.:443/Some/Path?b=2&a=1&b=3#section '))
      .toBe('https://example.com/Some/Path?b=2&a=1&b=3');
  });

  it('normalizes international hostnames without altering path case', () => {
    expect(normalizeUrl('https://éxample.com/Case')).toBe('https://xn--xample-9ua.com/Case');
  });

  it.each([
    'file:///etc/passwd', 'data:text/html,hello', 'javascript:alert(1)',
    'ftp://example.com', '//example.com', 'example.com', 'https:/example.com',
    'https://', 'https://[::gg]', 'https://example.com:65536',
    'https://user:pass@example.com', 'https://user@example.com', 'https://@example.com',
    'https://example.com/a\nb', 'https://example.com\\@127.0.0.1',
    'https://example.com/a b', 'https://example.com/\u0000',
  ])('rejects invalid or ambiguous URL %s', (value) => {
    expect(() => normalizeUrl(value)).toThrow(NetworkError);
    expect(() => normalizeUrl(value)).toThrow(expect.objectContaining({ code: 'INVALID_URL' }));
  });

  it('rejects excessive input length', () => {
    expect(() => normalizeUrl(`https://example.com/${'x'.repeat(4096)}`)).toThrow(NetworkError);
  });
});

describe('SSRF address policy', () => {
  it.each([
    'http://0.0.0.0', 'http://0.1.2.3', 'http://10.0.0.1', 'http://100.64.0.1',
    'http://100.127.255.254', 'http://127.0.0.1', 'http://127.0.0.2',
    'http://169.254.169.254', 'http://172.16.0.1', 'http://172.31.255.255',
    'http://192.168.1.1', 'http://192.0.2.1', 'http://198.51.100.1',
    'http://203.0.113.1', 'http://198.18.0.1', 'http://224.0.0.1', 'http://255.255.255.255',
    'http://[::]', 'http://[::1]', 'http://[fc00::1]', 'http://[fd00::1]',
    'http://[fe80::1]', 'http://[ff02::1]', 'http://[2001:db8::1]',
    'http://[::ffff:127.0.0.1]', 'http://[::ffff:169.254.169.254]',
    'http://[::ffff:192.168.1.1]', 'http://[64:ff9b::7f00:1]',
    'http://[2002:7f00:1::]', 'http://[2001::1]',
    'http://2130706433', 'http://0x7f000001', 'http://0177.0.0.1',
    'http://127.1', 'http://127.0.1', 'http://0x7f.1',
  ])('blocks reserved destination %s', async (input) => {
    await expect(resolveTarget(input)).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });
  });

  it.each([
    'localhost', 'localhost.', 'api.localhost', 'service.local', 'service.internal',
    'service.lan', 'service.home', 'router.home.arpa', 'intranet',
  ])('blocks internal hostname %s before DNS', async (hostname) => {
    const lookup = vi.fn(publicLookup);
    await expect(resolveTarget(`https://${hostname}`, { lookup })).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each(['8.8.8.8', '1.1.1.1', '93.184.216.34', '2001:4860:4860::8888', '2606:4700:4700::1111', '::ffff:8.8.8.8'])(
    'accepts public address %s', (address) => expect(isAllowedAddress(address)).toBe(true),
  );

  it.each(['not-an-address', '1.2.3.999', 'fe80::1%eth0', '2001:4860::1%eth0'])('rejects malformed or scoped address %s', (address) => {
    expect(isAllowedAddress(address)).toBe(false);
  });

  it('validates every A and AAAA answer before accepting a host', async () => {
    const lookup = async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '2001:4860:4860::8888', family: 6 },
      { address: '127.0.0.1', family: 4 },
    ];
    await expect(resolveTarget('https://example.com', { lookup })).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });
  });

  it('rejects a public A with a local AAAA answer', async () => {
    const lookup = async () => [{ address: '8.8.8.8', family: 4 }, { address: 'fd12::5', family: 6 }];
    await expect(resolveTarget('https://example.com', { lookup })).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });
  });

  it('rejects a DNS answer whose family does not match its address', async () => {
    await expect(resolveTarget('https://example.com', {
      lookup: async () => [{ address: '93.184.216.34', family: 6 }],
    })).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });
  });

  it('returns typed DNS failures without exposing resolver errors', async () => {
    await expect(resolveTarget('https://example.com', {
      lookup: async () => { throw new Error('Private resolver address and stack'); },
    })).rejects.toMatchObject({ code: 'DNS_FAILED', message: 'Não foi possível resolver o destino.' });
  });

  it('rejects empty DNS results', async () => {
    await expect(resolveTarget('https://example.com', { lookup: async () => [] }))
      .rejects.toMatchObject({ code: 'DNS_FAILED' });
  });

  it('bounds DNS resolution time', async () => {
    await expect(resolveTarget('https://example.com', {
      lookup: () => new Promise(() => {}), dnsTimeoutMs: 5,
    })).rejects.toMatchObject({ code: 'DNS_FAILED' });
  });

  it('allows local fixtures only through explicit trusted options', async () => {
    await expect(resolveTarget('http://127.0.0.1')).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });
    await expect(resolveTarget('http://127.0.0.1', { allowLocal: true })).resolves.toMatchObject({
      addresses: [{ address: '127.0.0.1', family: 4 }],
    });
    expect(isAllowedAddress('224.0.0.1', true)).toBe(false);
  });
});

describe('redirect and pinned transport boundaries', () => {
  it('rechecks the destination of an absolute redirect', async () => {
    const target = await resolveTarget('https://example.com', { lookup: publicLookup });
    await expect(resolveRedirect(target.url, 'http://169.254.169.254/latest/meta-data'))
      .rejects.toMatchObject({ code: 'SSRF_BLOCKED' });
  });

  it('rechecks a relative redirect against changed DNS answers', async () => {
    const lookup = vi.fn().mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }])
      .mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }]);
    const target = await resolveTarget('https://example.com/path', { lookup });
    await expect(resolveRedirect(target.url, '/another', { lookup })).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it('resolves valid relative locations without reordering query keys', async () => {
    const next = await resolveRedirect(new URL('https://example.com/path/one'), '../two?b=1&a=2', { lookup: publicLookup });
    expect(next.url.href).toBe('https://example.com/two?b=1&a=2');
  });

  it.each(['file:///secret', '//127.0.0.1/private', 'http://user:pass@example.com', 'http://@example.com', '//@example.com'])(
    'blocks dangerous redirect %s', async (location) => {
      await expect(resolveRedirect(new URL('https://example.com'), location, { lookup: publicLookup })).rejects.toBeInstanceOf(NetworkError);
    },
  );

  function invokeLookup(lookup: LookupFunction, hostname: string, options: { all?: boolean; family?: number } = {}) {
    return new Promise((resolve, reject) => {
      lookup(hostname, options, (error, address, family) => {
        if (error) reject(error);
        else resolve({ address, family });
      });
    });
  }

  it('pins the validated answer without repeating DNS resolution', async () => {
    const lookup = vi.fn(publicLookup);
    const target = await resolveTarget('https://example.com', { lookup });
    const pinned = createPinnedLookup(target);
    target.addresses[0]!.address = '127.0.0.1';
    await expect(invokeLookup(pinned, 'example.com')).resolves.toEqual({ address: '93.184.216.34', family: 4 });
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('refuses reuse of a pinned lookup for a different hostname', async () => {
    const target = await resolveTarget('https://example.com', { lookup: publicLookup });
    await expect(invokeLookup(createPinnedLookup(target), 'another.example')).rejects.toMatchObject({ code: 'EACCES' });
  });

  it('preserves family selection and the all-addresses Node lookup contract', async () => {
    const target = await resolveTarget('https://example.com', {
      lookup: async () => [{ address: '8.8.8.8', family: 4 }, { address: '2001:4860:4860::8888', family: 6 }],
    });
    await expect(invokeLookup(createPinnedLookup(target), 'example.com', { all: true, family: 6 }))
      .resolves.toEqual({ address: [{ address: '2001:4860:4860::8888', family: 6 }], family: undefined });
  });

  it('uses the validated address for an actual local socket and preserves Host', async () => {
    const server = createServer((incoming, response) => response.end(incoming.headers.host));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = server.address() as AddressInfo;
      const lookup = vi.fn(async () => [{ address: '127.0.0.1', family: 4 }]);
      const target = await resolveTarget(`http://fixture.example:${port}/`, { lookup, allowLocal: true });
      const body = await new Promise<string>((resolve, reject) => {
        const outgoing = request(target.url, { lookup: createPinnedLookup(target), agent: false }, (response) => {
          let contents = '';
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => { contents += chunk; });
          response.on('end', () => resolve(contents));
        });
        outgoing.on('error', reject);
        outgoing.end();
      });
      expect(body).toBe(`fixture.example:${port}`);
      expect(lookup).toHaveBeenCalledTimes(1);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
