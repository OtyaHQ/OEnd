# Test-only runtime; no source copied, no production ports, no credentials.
# Review and pin the approved image digest before an actual offline release.
FROM node:24-bookworm-slim
USER node
WORKDIR /workspace/OEnd
ENTRYPOINT ["bash", "/workspace/OEnd/scripts/rehearse-portable-ecosystem.sh", "/workspace/Atlas-Otya"]
