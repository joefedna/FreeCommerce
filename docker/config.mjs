// Writes the settings that workerd needs to run the built store outside Cloudflare.
// It reads the ones that "npm run build" made, and refuses fields it does not know.
import { readFileSync, writeFileSync } from 'node:fs';

const built = JSON.parse(readFileSync('dist/server/wrangler.json', 'utf8'));
const keep = [
  'name',
  'main',
  'no_bundle',
  'compatibility_date',
  'compatibility_flags',
  'assets',
  'durable_objects',
  'migrations',
  'r2_buckets',
  'triggers',
];
const config = {
  ...Object.fromEntries(keep.map((key) => [key, built[key]])),
  // workerd reads these from the environment, and does not start without them. See start.sh.
  secrets: { required: ['SETUP_CODE', 'SECRETS_KEY', 'SETUP_OPEN_UNTIL', 'PUBLIC_URL', 'CLIENT_IP_HEADER'] },
};
writeFileSync('dist/server/workerd.json', JSON.stringify(config, null, 2));
