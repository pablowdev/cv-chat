#!/bin/sh
set -e

DATA="/data"

# Fix ownership on bind-mounted volumes (Synology / NAS friendly).
# Haven runs as node (uid 1000). The folder alone is not enough to check:
# files copied in from another machine, or made by running Haven once
# outside the container, can belong to someone else inside a folder that is
# fine, and then the database cannot be opened. So the files
# Haven has to open are checked too, and everything is fixed in one pass.
NEEDS_CHOWN=false
for f in "$DATA" "$DATA/haven.db" "$DATA/haven.db-wal" "$DATA/haven.db-shm" "$DATA/.env" \
         "$DATA/uploads"; do
  if [ -e "$f" ] && [ "$(stat -c '%u' "$f" 2>/dev/null)" != "1000" ]; then
    NEEDS_CHOWN=true
    break
  fi
done
if [ "$NEEDS_CHOWN" = "true" ]; then
  if ! chown -R node:node "$DATA" 2>/dev/null; then
    echo "⚠️  Could not hand $DATA to the node user (uid 1000 in the container). If Haven"
    echo "   cannot open its database, fix the owner from the host: with Docker,"
    echo "   chown -R 1000:1000 <data folder>; with rootless Podman,"
    echo "   podman unshare chown -R 1000:1000 <data folder>."
  fi
fi

exec gosu node "$@"
