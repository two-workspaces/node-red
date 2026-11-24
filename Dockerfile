FROM nodered/node-red:5.0.10

# The entrypoint starts as root to hand the Railway volume to node-red, then drops to
# that user with su-exec.
USER root
RUN apk add --no-cache su-exec
COPY railway-settings.js /opt/railway/settings.js
COPY railway-entrypoint.sh /usr/local/bin/railway-entrypoint
RUN chmod 755 /usr/local/bin/railway-entrypoint && chmod 644 /opt/railway/settings.js

# The base image's Docker healthcheck reads /data/settings.js, which this image does
# not use. Railway probes /healthcheck over HTTP instead.
HEALTHCHECK NONE
ENV PORT=1880
EXPOSE 1880
ENTRYPOINT ["railway-entrypoint"]
