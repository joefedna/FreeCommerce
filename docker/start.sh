#!/bin/sh
# Starts the store in the container. See "Railway or your own server" in README.md.
set -eu

if [ -n "${RAILWAY_ENVIRONMENT_ID:-}" ]; then
  : "${PUBLIC_URL:=${RAILWAY_PUBLIC_DOMAIN:+https://$RAILWAY_PUBLIC_DOMAIN}}"
  : "${CLIENT_IP_HEADER:=X-Real-IP}"
  if [ "${RAILWAY_VOLUME_MOUNT_PATH:-}" != /data ]; then
    echo "Add a volume to this service with the mount path /data. Without it, every deploy starts an empty store." >&2
    exit 1
  fi
fi
: "${CLIENT_IP_HEADER:=X-Forwarded-For}"

case "${PUBLIC_URL:-}" in
  http://* | https://*) ;;
  *)
    echo "Set PUBLIC_URL to the address of your store, such as https://shop.example.in" >&2
    exit 1
    ;;
esac
: "${SETUP_CODE:=}"
if [ -n "$SETUP_CODE" ] && [ "$(printf %s "$SETUP_CODE" | wc -c)" -lt 16 ]; then
  echo "SETUP_CODE needs at least 16 characters. You can also leave it out." >&2
  exit 1
fi
# Encrypts the keys of payment gateways and other services in /data. Never keep it in that folder.
: "${SECRETS_KEY:=}"
if [ -z "$SECRETS_KEY" ]; then
  echo "SECRETS_KEY is not set, so the keys of your payment gateway are saved unencrypted. See SECURITY.md"
elif [ "$(printf %s "$SECRETS_KEY" | wc -c)" -lt 32 ]; then
  echo "SECRETS_KEY needs at least 32 characters, for example from: openssl rand -hex 32" >&2
  exit 1
fi
# For an hour after each start, a store that has no owner yet can be set up without the code. Railway makes
# that code by itself, so there nobody has to look it up. Elsewhere, whoever set one wants it asked for.
SETUP_OPEN_UNTIL=0
if [ -z "$SETUP_CODE" ] || [ -n "${RAILWAY_ENVIRONMENT_ID:-}" ]; then
  SETUP_OPEN_UNTIL=$(($(date +%s) + 3600))
fi
export PUBLIC_URL CLIENT_IP_HEADER SETUP_CODE SECRETS_KEY SETUP_OPEN_UNTIL
echo "Your store is at ${PUBLIC_URL%/}. If it is new, set it up within an hour at ${PUBLIC_URL%/}/setup"

# A new volume belongs to root, and the store does not run as root.
[ "$(stat -c %u /data)" = 1000 ] || chown -R 1000:1000 /data

exec setpriv --reuid=1000 --regid=1000 --clear-groups \
  workerd serve --experimental -s "http=*:${PORT:-8080}" --data-dir /data /store/server/workerd.json
