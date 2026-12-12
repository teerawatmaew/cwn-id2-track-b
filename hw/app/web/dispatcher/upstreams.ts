// X-Upstream bookkeeping for upstream_stats. NGINX reports $upstream_addr as resolved IP:port
// ("172.18.0.4:8000"), or as a list when it moved on to the next server
// ("172.18.0.5:8000, 172.18.0.4:8000"). The rows registered in upstream_stats use service
// names (mock-ai-0:…, mock-ai-1:…), so each address is mapped back to the row whose host
// resolves to that IP. Resolved IPs are cached and kept, so a stopped container (whose name no
// longer resolves) still maps to its own row and can be shown as down.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export type Resolver = (host: string) => Promise<string[]>;

const defaultResolver: Resolver = async (host) => (await lookup(host, { all: true })).map((a) => a.address);

/** All addresses in an X-Upstream header, in the order NGINX tried them (the last one answered). */
export function splitUpstream(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(/\s*,\s*|\s+:\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** "host:port" → {host, port}; IPv6 hosts may be bracketed. */
export function hostPort(addr: string): { host: string; port: string } {
  const i = addr.lastIndexOf(':');
  if (i <= 0) return { host: addr, port: '' };
  return { host: addr.slice(0, i).replace(/^\[|\]$/g, ''), port: addr.slice(i + 1) };
}

export class UpstreamNames {
  private readonly resolve: Resolver;
  private byIp = new Map<string, Set<string>>();

  constructor(resolve: Resolver = defaultResolver) {
    this.resolve = resolve;
  }

  /** Learn the registered row names and resolve the host of each named (non-IP) row. */
  async refresh(keys: string[]): Promise<void> {
    await Promise.all(
      keys.map(async (key) => {
        const { host } = hostPort(key);
        if (!host || isIP(host)) return;
        try {
          for (const ip of await this.resolve(host)) {
            const set = this.byIp.get(ip) ?? new Set<string>();
            set.add(key);
            this.byIp.set(ip, set);
          }
        } catch {
          // Host gone (container stopped): keep what was resolved before.
        }
      }),
    );
  }

  /** The upstream_stats row for one address NGINX reported. */
  keyFor(addr: string): string {
    const { host, port } = hostPort(addr);
    const named = this.byIp.get(host);
    if (named?.size === 1) return [...named][0];
    if (named && named.size > 1) {
      const samePort = [...named].find((k) => hostPort(k).port === port);
      if (samePort) return samePort;
    }
    return addr;
  }
}
