# Backup image: PostgreSQL client tools (same major version as the server) + restic (encrypted, deduplicated, verifiable backups).
FROM postgres:17-bookworm
RUN apt-get update \
 && apt-get install -y --no-install-recommends restic curl ca-certificates openssh-client jq tzdata util-linux \
 && rm -rf /var/lib/apt/lists/*
COPY backup.sh /usr/local/bin/backup.sh
RUN chmod 755 /usr/local/bin/backup.sh
ENTRYPOINT ["bash", "/usr/local/bin/backup.sh"]
