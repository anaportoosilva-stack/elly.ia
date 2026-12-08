#!/usr/bin/env bash
# Gera certificado autoassinado para testar HTTPS localmente (NÃO use em produção).
set -euo pipefail
mkdir -p certs
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout certs/dev-key.pem -out certs/dev-cert.pem \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
echo "Certificado criado em certs/. Rode:"
echo "  SSL_CERT_PATH=certs/dev-cert.pem SSL_KEY_PATH=certs/dev-key.pem npm run dev"
