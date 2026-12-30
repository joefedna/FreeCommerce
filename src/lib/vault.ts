// Encrypts the keys and passwords that a store keeps for other services: payment gateways, email,
// WhatsApp, couriers, the assistant, and what signs its own webhooks. The key to them is the secret
// SECRETS_KEY of the Worker, which is not in the database. Only the store's Durable Object uses it.

const MARK = 'sealed:v1:';
const SHORTEST = 32;
const encoder = new TextEncoder();

/** Rows of the config table that hold a key or password. */
export const SECRET_ROWS = ['email.resend', 'whatsapp.cloud', 'courier.shiprocket', 'assistant.key'];
export const SECRET_ROWS_START = 'payments.gateway.';
export const isSecretRow = (key: string) => key.startsWith(SECRET_ROWS_START) || SECRET_ROWS.includes(key);

export const isSealed = (text: string) => text.startsWith(MARK);

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

type Key = { id: string; key: CryptoKey };

export class Vault {
  private keys: Promise<Key[]> | null = null;

  /**
   * `secret` can be several keys separated by commas. The first one encrypts and all of them decrypt,
   * so that the key can be changed. `store` gives every store a key of its own.
   */
  constructor(
    private secret: string | undefined,
    private store: string
  ) {}

  private get given() {
    return (this.secret ?? '').split(',').map((k) => k.trim()).filter(Boolean);
  }

  get on() {
    return this.given.length > 0;
  }

  /** Why the key cannot be used, or null. */
  get problem(): string | null {
    return this.given.some((k) => k.length < SHORTEST) ? `SECRETS_KEY needs at least ${SHORTEST} characters. Change it where the store is deployed, and try again` : null;
  }

  private all(): Promise<Key[]> {
    this.keys ??= Promise.all(
      this.given.map(async (secret) => {
        const main = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveBits']);
        const derive = (use: string, bits: number) =>
          crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(this.store), info: encoder.encode(`freecommerce ${use}`) }, main, bits);
        const [id, raw] = await Promise.all([derive('key id', 64), derive('secrets', 256)]);
        return {
          id: Array.from(new Uint8Array(id), (b) => b.toString(16).padStart(2, '0')).join(''),
          key: await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']),
        };
      })
    );
    return this.keys;
  }

  /** Whether the text is as it should be: encrypted with the newest key. */
  async isCurrent(text: string): Promise<boolean> {
    const [newest] = await this.all();
    return text.startsWith(`${MARK}${newest.id}:`);
  }

  /** `name` is where the text is kept. It cannot be opened when someone moves it to another place. */
  async seal(name: string, text: string): Promise<string> {
    const [{ id, key }] = await this.all();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(name) }, key, encoder.encode(text));
    return `${MARK}${id}:${toBase64(iv)}:${toBase64(new Uint8Array(sealed))}`;
  }

  /** Null when none of the keys fits. */
  async open(name: string, text: string): Promise<string | null> {
    if (!isSealed(text)) return text;
    const [id, iv, sealed] = text.slice(MARK.length).split(':');
    const found = (await this.all()).find((k) => k.id === id);
    if (!found) return null;
    try {
      return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv), additionalData: encoder.encode(name) }, found.key, fromBase64(sealed)));
    } catch {
      return null;
    }
  }
}

export const webhookSecret = (id: string) => `webhook.${id}`;
