import { pathToFileURL } from 'node:url';

const origin = 'https://docs.decepticon.red';
const targets = [
  { url: `${origin}/`, markers: ['Decepticon'] },
  { url: `${origin}/en/introduction/overview`, markers: ['Decepticon', 'Overview'] },
];
const maxBytes = 2 * 1024 * 1024;

// Redirects remain on the original origin, so a parked domain or login redirect
// cannot masquerade as an available documentation site.
export async function checkPage({ url, markers }, { timeoutMs = 15000 } = {}) {
  const initial = new URL(url);
  const signal = AbortSignal.timeout(timeoutMs);
  let current = initial;
  try {
    for (let redirects = 0; redirects <= 3; redirects++) {
      const response = await fetch(current, { redirect: 'manual', signal });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location || redirects === 3) {
          await response.body?.cancel();
          return `redirect failure at ${current}: missing location or more than 3 redirects`;
        }
        const next = new URL(location, current);
        await response.body?.cancel();
        if (next.origin !== initial.origin || next.username || next.password) {
          return `redirect policy failure at ${current}: redirect must stay on ${initial.origin}`;
        }
        current = next;
        continue;
      }
      if (response.status !== 200) {
        await response.body?.cancel();
        return `HTTP ${response.status} at ${current}`;
      }
      if (!/^text\/html(?:\s*;|\s*$)/i.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel();
        return `content failure at ${current}: expected HTML`;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let body = '';
      let bytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBytes) {
          await reader.cancel();
          return `content failure at ${current}: response exceeds ${maxBytes} bytes`;
        }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
      if (/<title[^>]*>\s*(?:error|not found|access denied|service unavailable|attention required|just a moment)\b/i.test(body) ||
          markers.some(marker => !body.toLowerCase().includes(marker.toLowerCase()))) {
        return `content failure at ${current}: error page or expected documentation markers missing`;
      }
      return null;
    }
  } catch (error) {
    return `transport failure at ${current}: ${error.cause?.code ?? error.name} (${error.cause?.message ?? error.message})`;
  }
}

async function main() {
  let failed = false;
  for (const target of targets) {
    const error = await checkPage(target);
    if (error) {
      failed = true;
      console.error(`FAIL ${target.url}: ${error}`);
    } else {
      console.log(`PASS ${target.url}`);
    }
  }
  if (failed) {
    console.error('A successful Mintlify deployment does not prove public HTTPS availability. Check the failing URL from another network, then inspect the Mintlify custom-domain status, DNS, TLS certificate and provider logs; contact the domain/hosting operator if needed. No production settings were changed.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
