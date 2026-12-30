#!/usr/bin/env npx tsx

async function hashKey(key: string): Promise<string> {
  const data = new TextEncoder().encode(key);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateApiKey(prefix: 'pk' | 'sk'): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const key = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${key}`;
}

async function init() {
  const isRemote = process.argv.includes('--remote');
  const baseUrl = isRemote 
    ? process.env.STORE_URL || 'https://freecommerce.your-name.workers.dev'
    : 'http://localhost:8787';
  const envLabel = isRemote ? 'PRODUCTION' : 'LOCAL';
  
  console.log(`Setting up your store (${envLabel})...\n`);

  if (isRemote && !process.env.STORE_URL) {
    console.log('Set STORE_URL, and the SETUP_CODE secret of the Worker, e.g.:');
    console.log('   STORE_URL=https://shop.example.com SETUP_CODE=... npx tsx scripts/init.ts --remote\n');
  }

  const publicKey = generateApiKey('pk');
  const adminKey = generateApiKey('sk');
  const publicHash = await hashKey(publicKey);
  const adminHash = await hashKey(adminKey);
  const publicId = crypto.randomUUID();
  const adminId = crypto.randomUUID();

  console.log('Creating API keys via /v1/setup/init...');
  
  const response = await fetch(`${baseUrl}/v1/setup/init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      setup_code: process.env.SETUP_CODE,
      keys: [
        { id: publicId, key_hash: publicHash, key_prefix: 'pk_', role: 'public' },
        { id: adminId, key_hash: adminHash, key_prefix: 'sk_', role: 'admin' },
      ]
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to create API keys: ${response.status} ${error}`);
  }

  console.log(`
The store is ready. Save these keys, they are shown only once:

  Public:  ${publicKey}
  Admin:   ${adminKey}

Next:
  1. Open ${baseUrl}/admin and sign in with the admin key.
  2. On Payments, choose a gateway and enter its keys.
  3. For demo data: npx tsx scripts/seed.ts ${baseUrl} ${adminKey}
`);
}

init().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
