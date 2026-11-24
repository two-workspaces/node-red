#!/bin/sh
# Starts as root to prepare the volume, then runs Node-RED as its own user. Nothing
# here exits on a bad variable: each step logs and falls back, so a typo can't leave
# the service crash-looping.
log() { echo "railway: $*"; }

case "${PORT:-}" in
  ''|*[!0-9]*) log "PORT='${PORT:-}' is not a number, using 1880"; PORT=1880 ;;
esac
export PORT

# Railway mounts the volume owned by root, and Node-RED runs as node-red (uid 1000),
# which then can't save flows or install nodes. Hand the volume over once.
mkdir -p /data
if [ "$(stat -c %u /data 2>/dev/null)" != "$(id -u node-red)" ]; then
  chown -R node-red:node-red /data || log "warning: can't change the owner of /data; flows may not save"
fi

# Small plans (Free 0.5 GB, Trial 1 GB) cap the whole service's memory. A busy flow, or
# installing nodes from the palette, grows past that and the kernel OOM-kills Node-RED,
# which Railway counts as a failed deploy. Cap Node's heap at 60% of the limit there, so
# V8 collects garbage harder instead. Services over 2 GB, or with NODE_OPTIONS set, keep
# the default.
mem=$(cat /sys/fs/cgroup/memory.max 2>/dev/null || cat /sys/fs/cgroup/memory/memory.limit_in_bytes 2>/dev/null || echo max)
case "$mem" in ''|*[!0-9]*) mem=max ;; esac
if [ -z "${NODE_OPTIONS:-}" ] && [ "$mem" != max ] && [ "$mem" -le $((2 * 1024 * 1024 * 1024)) ]; then
  heap=$((mem * 6 / 10 / 1024 / 1024))
  export NODE_OPTIONS="--max-old-space-size=${heap}"
  log "memory limit $((mem / 1024 / 1024)) MB: capping Node's heap at ${heap} MB"
fi

# Nodes installed from the palette land in /data/node_modules. npm's download cache
# stays off the volume, where it would only take space (a Free volume is 0.5 GB).
export HOME=/usr/src/node-red npm_config_cache=/tmp/.npm
cd /usr/src/node-red || exit 1
exec su-exec node-red node node_modules/node-red/red.js \
  --userDir /data --settings /opt/railway/settings.js "$@"
