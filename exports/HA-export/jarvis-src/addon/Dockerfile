ARG BUILD_FROM=node:22-alpine
FROM ${BUILD_FROM}

SHELL ["/bin/sh", "-o", "pipefail", "-c"]

# System dependencies + Node.js (falls nicht im Base-Image)
RUN apk add --no-cache \
    nodejs \
    npm \
    python3 \
    py3-pip \
    ffmpeg \
    bash \
    curl \
    git \
    build-base \
    python3-dev \
    sqlite

# Claude CLI
RUN npm install -g @anthropic-ai/claude-code

# Startup — run.sh from shared volume so edits apply without rebuild
WORKDIR /config/jarvis-v3

CMD ["bash", "/config/jarvis-v3/addon/run.sh"]
