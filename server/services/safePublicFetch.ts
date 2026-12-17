import dns from 'node:dns/promises';
import net from 'node:net';

export function normalizeIpHost(ipOrHost: string): string {
  const unwrapped = ipOrHost.trim().toLowerCase().replace(/^\[(.*)\]$/, '$1');
  const withoutZone = unwrapped.split('%')[0] || unwrapped;
  if (withoutZone.startsWith('::ffff:')) {
    const tail = withoutZone.slice(7);
    if (net.isIPv4(tail)) return tail;
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16);
      const lo = Number.parseInt(hexMatch[2], 16);
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }
  return withoutZone;
}

export function isPrivateOrDisallowedIp(ip: string): boolean {
  const normalized = normalizeIpHost(ip);

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS external URLs are permitted.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URL are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Local or internal hostnames are blocked.');
  }

  const bareHost = normalizeIpHost(host);
  if (net.isIP(bareHost)) {
    if (isPrivateOrDisallowedIp(bareHost)) {
      throw new Error('Private or reserved IP targets are blocked.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error(`DNS lookup returned no addresses for ${host}.`);
  }
  for (const rec of records) {
    if (isPrivateOrDisallowedIp(rec.address)) {
      throw new Error('Target hostname resolved to a private or reserved network address.');
    }
  }

  return parsed;
}

export async function safePublicFetchText(
  rawUrl: string,
  options?: {
    method?: 'GET' | 'HEAD';
    maxBytes?: number;
    timeoutMs?: number;
    maxRedirects?: number;
  }
): Promise<{
  finalUrl: string;
  status: number;
  headers: Headers;
  text: string;
}> {
  const maxBytes = options?.maxBytes ?? 512 * 1024;
  const timeoutMs = options?.timeoutMs ?? 5000;
  const maxRedirects = options?.maxRedirects ?? 3;

  let currentUrl = rawUrl;
  let hops = 0;

  while (true) {
    const validated = await assertSafePublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(validated.toString(), {
        method: options?.method ?? 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'JOBBRIDGE-AI-Verifier/1.0',
          Accept: 'application/rss+xml, application/atom+xml, application/json, text/html, */*;q=0.8',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        await res.body?.cancel().catch(() => undefined);
        if (!location || hops >= maxRedirects) {
          return {
            finalUrl: validated.toString(),
            status: res.status,
            headers: res.headers,
            text: '',
          };
        }
        currentUrl = new URL(location, validated).toString();
        hops += 1;
        continue;
      }

      if ((options?.method ?? 'GET') === 'HEAD' || !res.body) {
        if ((options?.method ?? 'GET') === 'HEAD') {
          await res.body?.cancel().catch(() => undefined);
        }
        return {
          finalUrl: validated.toString(),
          status: res.status,
          headers: res.headers,
          text: '',
        };
      }

      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            const remaining = maxBytes - total;
            if (remaining <= 0) break;
            chunks.push(value.byteLength > remaining ? value.subarray(0, remaining) : value);
            total += Math.min(value.byteLength, remaining);
            if (total >= maxBytes) break;
          }
        }
      } finally {
        await reader.cancel().catch(() => undefined);
      }

      const combined = Buffer.concat(chunks.map((c) => Buffer.from(c)));
      return {
        finalUrl: validated.toString(),
        status: res.status,
        headers: res.headers,
        text: combined.toString('utf-8'),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function extractHtmlTitleAndPublishedDate(html: string): {
  title: string | null;
  publishedDate: string | null;
} {
  const titleMatch =
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html) ||
    /<title[^>]*>([^<]+)<\/title>/i.exec(html);
  const title = titleMatch?.[1]?.replace(/\s+/g, ' ').trim() ?? null;

  const dateMatch =
    /<meta[^>]+(?:property|name)=["'](?:article:published_time|article:modified_time|publishdate|pubdate|date|dc\.date\.issued|last-modified)["'][^>]+content=["']([^"']+)["']/i.exec(
      html
    ) ||
    /"datePublished"\s*:\s*"([^"]+)"/i.exec(html) ||
    /<time[^>]+datetime=["']([^"']+)["']/i.exec(html);

  let publishedDate: string | null = null;
  if (dateMatch?.[1]) {
    const parsed = new Date(dateMatch[1].trim());
    if (!Number.isNaN(parsed.getTime())) {
      publishedDate = parsed.toISOString();
    }
  }

  return { title, publishedDate };
}
