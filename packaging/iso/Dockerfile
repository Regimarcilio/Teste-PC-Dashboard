# Imagem reprodutível para construir o ISO remasterizado do SystemRescue.
# Uso: scripts/build_iso.sh --docker
FROM debian:bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        file \
        mtools \
        patch \
        rsync \
        squashfs-tools \
        xorriso \
        xz-utils \
    && rm -rf /var/lib/apt/lists/*

# O script roda com --user $(id -u):$(id -g); HOME é definido em runtime.
WORKDIR /work
