#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
VPS_HOST="root@177.153.35.25"
REMOTE_DIR="/opt/projetos/keyguard"

echo "============================================"
echo "   KeyGuard - Sync GitHub & Deploy Locaweb"
echo "============================================"
echo ""

if [ ! -d "$SCRIPT_DIR/.git" ]; then
    echo "[ERRO] Repositorio Git nao encontrado em: $SCRIPT_DIR"
    read -r -p "Pressione Enter para fechar..."
    exit 1
fi

echo ">>> Verificando alteracoes locais..."
if [ -n "$(git -C "$SCRIPT_DIR" status --porcelain)" ]; then
    echo ""
    git -C "$SCRIPT_DIR" status -sb
    echo ""
    read -r -p "Deseja commitar tudo antes do push? (s/N): " RESP
    if [[ "$RESP" =~ ^[sS]$ ]]; then
        read -r -p "Mensagem do commit (Enter = 'chore: atualizacao de deploy'): " MSG
        MSG="${MSG:-chore: atualizacao de deploy}"
        git -C "$SCRIPT_DIR" add -A
        git -C "$SCRIPT_DIR" commit -m "$MSG"
    else
        echo "[CANCELADO] Faca o commit manualmente e tente novamente."
        read -r -p "Pressione Enter para fechar..."
        exit 1
    fi
fi

echo ">>> Enviando keyGuard para o GitHub (origin main)..."
git -C "$SCRIPT_DIR" push origin main
echo ""

if ! ssh-add -l >/dev/null 2>&1; then
    echo ">>> Carregando chave SSH local..."
    ssh-add "$HOME/.ssh/id_ed25519"
fi

echo ">>> Conectando na Locaweb ($VPS_HOST) e atualizando o KeyGuard..."
ssh -A "$VPS_HOST" bash -s <<EOF
set -euo pipefail
export GIT_SSH_COMMAND="ssh -o StrictHostKeyChecking=accept-new"

echo "---> git pull em $REMOTE_DIR"
git -C "$REMOTE_DIR" pull --ff-only origin main

echo "---> Build sequencial e subida dos containers..."
cd "$REMOTE_DIR"
docker compose -f docker-compose.prod.yml build keyguard-api
docker compose -f docker-compose.prod.yml build keyguard-admin
docker compose -f docker-compose.prod.yml up -d

echo ""
echo "---> Health check interno da API:"
sleep 3
curl -sf http://127.0.0.1:4005/health
echo ""
echo ""
echo "---> Status dos containers:"
docker compose -f docker-compose.prod.yml ps
EOF

echo ""
echo "Deploy do KeyGuard concluido!"
read -r -p "Pressione Enter para fechar..."
