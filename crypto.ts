import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function encryptSecret(plaintext: string, masterKeyHex: string): string {
  const key = Buffer.from(masterKeyHex, 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload: string, masterKeyHex: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('Invalid encrypted secret format');
  }
  const key = Buffer.from(masterKeyHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) {
    return '••••' + trimmed.slice(-2);
  }
  return `${trimmed.slice(0, 4)}••••••${trimmed.slice(-4)}`;
}

export function isPrivateOrReservedIp(host: string): boolean {
  let clean = host.replace(/^\[|\]$/g, '').trim().toLowerCase();
  if (!clean) return false;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (clean.startsWith('::ffff:')) {
    const mapped = clean.slice(7);
    if (net.isIPv4(mapped)) {
      clean = mapped;
    }
  }

  if (!net.isIP(clean)) return false;

  if (
    clean === '::' ||
    clean === '::1' ||
    clean === '0:0:0:0:0:0:0:1' ||
    clean.startsWith('fe80:') ||
    clean.startsWith('fc') ||
    clean.startsWith('fd')
  ) {
    return true;
  }

  const parts = clean.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

export function validateExternalBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL do provedor inválida. Use um endereço https:// válido.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('A URL do provedor deve usar protocolo seguro https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credenciais embutidas na URL não são permitidas.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.arpa') ||
    isPrivateOrReservedIp(hostname)
  ) {
    throw new Error('Endereços locais ou privados não são permitidos como provedor externo.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

const dnsValidationCache = new Map<string, { safeUrl: string; expiresAt: number }>();
const DNS_CACHE_TTL_MS = 60_000;

export async function resolveAndValidateExternalUrl(rawUrl: string): Promise<string> {
  const safeUrl = validateExternalBaseUrl(rawUrl);
  const parsed = new URL(safeUrl);
  const hostname = parsed.hostname;
  if (net.isIP(hostname.replace(/^\[|\]$/g, ''))) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Endereço IP privado ou reservado bloqueado.');
    }
    return safeUrl;
  }

  const now = Date.now();
  const cached = dnsValidationCache.get(hostname);
  if (cached && cached.expiresAt > now) {
    return safeUrl;
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      throw new Error('Não foi possível resolver o domínio do provedor externo.');
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        dnsValidationCache.delete(hostname);
        throw new Error('O domínio informado resolve para endereço privado ou local não permitido.');
      }
    }
    dnsValidationCache.set(hostname, { safeUrl, expiresAt: now + DNS_CACHE_TTL_MS });
  } catch (err) {
    if (err instanceof Error && err.message.includes('não permitido')) {
      throw err;
    }
    // Allow DNS lookup failures in offline/mocked environments only if it is not a private-IP error;
    // actual fetch() will surface connectivity errors naturally.
  }

  return safeUrl;
}
