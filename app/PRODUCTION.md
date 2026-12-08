# Execução em produção

A imagem é construída pelo `Dockerfile` e inicia o servidor com `npm start`.

- Porta padrão: `3000`, respeitando `PORT` quando fornecida pelo ambiente.
- Health check: `GET /_app/health` retorna HTTP 200 sem autenticação.
- O frontend é compilado em `dist/` durante a construção da imagem.
- Dados duráveis devem usar o banco gerenciado; o filesystem do container é efêmero.

## HTTPS

O app já força HTTPS em produção (`NODE_ENV=production`): requisições HTTP recebem redirecionamento 308 e as respostas HTTPS enviam HSTS. `localhost` e `/_app/health` ficam isentos. Para desligar, use `FORCE_HTTPS=false`.

**Opção 1 — Plataforma com HTTPS (Cloud Run, Render, Fly, Railway etc.):** não configure nada. A plataforma termina o TLS e o app lê `X-Forwarded-Proto`. Os cookies de sessão já saem como `Secure`.

**Opção 2 — TLS direto no Node (VPS própria):** gere o certificado (ex.: `certbot certonly --standalone -d seu-dominio.com`) e defina:

```
SSL_CERT_PATH=/etc/letsencrypt/live/seu-dominio.com/fullchain.pem
SSL_KEY_PATH=/etc/letsencrypt/live/seu-dominio.com/privkey.pem
PORT=443
HTTP_REDIRECT_PORT=80
```

Portas 80/443 exigem permissão de root (ou `setcap 'cap_net_bind_service=+ep'` no binário do Node). Renove o certificado e reinicie o app a cada renovação.

**Teste local com HTTPS:** `npm run cert:dev` e depois `SSL_CERT_PATH=certs/dev-cert.pem SSL_KEY_PATH=certs/dev-key.pem npm run dev`. O navegador avisará que o certificado é autoassinado; é esperado. Não use em produção.

O PWA e a instalação no iPhone exigem HTTPS (exceto em `localhost`).
