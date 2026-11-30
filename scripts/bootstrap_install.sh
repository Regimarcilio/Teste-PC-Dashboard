#!/usr/bin/env bash
# ============================================================
# Bootstrap de instalação com validação prévia
#
# Baixa (ou usa) o validador, verifica o SHA256, executa e decide
# exclusivamente pelo código de saída:
#   0 = válido
#   1 = inválido (requisito crítico não atendido)
#   2 = válido com avisos
#
# Nunca usa `source` na saída do validador e nunca executa conteúdo
# baixado sem verificação de integridade.
# ============================================================
set -Eeuo pipefail
umask 077
IFS=$'\n\t'

SCRIPT_NAME="$(basename "$0")"
WORKDIR=""
VALIDATOR_URL="${VALIDATOR_URL:-}"
VALIDATOR_SHA256="${VALIDATOR_SHA256:-}"
VALIDATOR_LOCAL="${VALIDATOR_LOCAL:-}"
API_URL="${TF_API_URL:-}"
ALLOW_HTTP="${ALLOW_HTTP:-0}"
STRICT_UPLOAD="${STRICT_UPLOAD:-0}"
DRY_RUN=0
NO_UPLOAD=0

usage() {
    cat <<EOF
Uso: $SCRIPT_NAME [opções]

Fontes do validador (escolha uma):
  --validator PATH   Usa um executável local (ex.: /run/validator/validate_preinstall)
  --url URL          Baixa o executável (exige --sha256)

Integridade (obrigatória):
  --sha256 HEX       SHA256 esperado do executável

Publicação opcional:
  --api-url URL      Envia o relatório JSON para URL/validation (https)
  --allow-http       Permite http:// (somente laboratório)
  --strict-upload    Falha se o upload não funcionar
  --no-upload        Não envia relatório

Outros:
  --dry-run          Verifica download/checksum e sai
  -h, --help         Mostra esta ajuda

Variáveis equivalentes: VALIDATOR_URL, VALIDATOR_SHA256, VALIDATOR_LOCAL,
TF_API_URL, ALLOW_HTTP, STRICT_UPLOAD.
EOF
}

log() { printf '%s\n' "$*" >&2; }
die() { log "ERRO: $*"; exit 1; }

# shellcheck disable=SC2317  # called by trap on EXIT
cleanup() {
    if [[ -n "$WORKDIR" && -d "$WORKDIR" ]]; then
        rm -rf -- "$WORKDIR"
    fi
}
trap cleanup EXIT

while (($#)); do
    case "$1" in
        --validator)
            [[ $# -ge 2 ]] || die "--validator exige um caminho"
            VALIDATOR_LOCAL="$2"
            shift 2
            ;;
        --url)
            [[ $# -ge 2 ]] || die "--url exige uma URL"
            VALIDATOR_URL="$2"
            shift 2
            ;;
        --sha256)
            [[ $# -ge 2 ]] || die "--sha256 exige um hash"
            VALIDATOR_SHA256="$2"
            shift 2
            ;;
        --api-url)
            [[ $# -ge 2 ]] || die "--api-url exige uma URL"
            API_URL="$2"
            shift 2
            ;;
        --allow-http) ALLOW_HTTP=1; shift ;;
        --strict-upload) STRICT_UPLOAD=1; shift ;;
        --no-upload) NO_UPLOAD=1; shift ;;
        --dry-run) DRY_RUN=1; shift ;;
        -h|--help) usage; exit 0 ;;
        *) die "argumento desconhecido: $1" ;;
    esac
done

[[ -n "$VALIDATOR_LOCAL" || -n "$VALIDATOR_URL" ]] \
    || die "informe --validator PATH ou --url URL"
[[ -n "$VALIDATOR_LOCAL" && -n "$VALIDATOR_URL" ]] \
    && die "use apenas --validator ou --url, não ambos"
[[ -n "$VALIDATOR_SHA256" ]] || die "--sha256 é obrigatório (integridade do executável)"
[[ "$VALIDATOR_SHA256" =~ ^[0-9a-fA-F]{64}$ ]] || die "--sha256 deve ter 64 caracteres hexadecimais"

if [[ -n "$API_URL" ]]; then
    if [[ "$API_URL" != https://* && "$ALLOW_HTTP" != "1" ]]; then
        die "a API exige https:// (use --allow-http somente em laboratório)"
    fi
fi

WORKDIR="$(mktemp -d "${TMPDIR:-/tmp}/validate-preinstall.XXXXXX")"
BIN="$WORKDIR/validate_preinstall"
REPORT="$WORKDIR/report.json"

if [[ -n "$VALIDATOR_LOCAL" ]]; then
    [[ -f "$VALIDATOR_LOCAL" ]] || die "validador não encontrado: $VALIDATOR_LOCAL"
    cp -- "$VALIDATOR_LOCAL" "$BIN"
else
    command -v curl >/dev/null 2>&1 || command -v wget >/dev/null 2>&1 \
        || die "curl ou wget é necessário para baixar o validador"

    case "$VALIDATOR_URL" in
        https://*) PROTO="=https" ;;
        http://*)
            [[ "$ALLOW_HTTP" == "1" ]] || die "URL http:// recusada; use https://"
            PROTO="=http,https"
            ;;
        *) die "URL inválida: use http(s)://" ;;
    esac

    log "Baixando validador de $VALIDATOR_URL ..."
    if command -v curl >/dev/null 2>&1; then
        curl --fail --silent --show-error --location --proto "$PROTO" \
            --tlsv1.2 --max-time 60 -o "$BIN" "$VALIDATOR_URL" \
            || die "falha no download do validador"
    else
        if [[ "$PROTO" == "=https" ]]; then
            wget --https-only --timeout=60 -q -O "$BIN" "$VALIDATOR_URL" \
                || die "falha no download do validador"
        else
            wget --timeout=60 -q -O "$BIN" "$VALIDATOR_URL" \
                || die "falha no download do validador"
        fi
    fi
fi

chmod 700 "$BIN"

if command -v sha256sum >/dev/null 2>&1; then
    ACTUAL_SHA="$(sha256sum "$BIN" | awk '{print $1}')"
else
    ACTUAL_SHA="$(shasum -a 256 "$BIN" | awk '{print $1}')"
fi
EXPECTED_SHA="$(printf '%s' "$VALIDATOR_SHA256" | tr '[:upper:]' '[:lower:]')"
if [[ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]]; then
    die "SHA256 não confere (esperado: $EXPECTED_SHA; obtido: $ACTUAL_SHA)"
fi
log "Integridade verificada: $ACTUAL_SHA"

if [[ "$DRY_RUN" == "1" ]]; then
    log "Dry-run concluído; executável pronto em $BIN"
    exit 0
fi

# O código de saída é o contrato. Não interpretamos a saída como shell.
set +e
"$BIN" --format human --save "$REPORT"
RC=$?
set -e

case "$RC" in
    0) log "Resultado: SUCESSO (apto para instalação)" ;;
    2) log "Resultado: ATENÇÃO (apto, com avisos)" ;;
    1) log "Resultado: REPROVADO (requisito crítico não atendido)" ;;
    *) log "Resultado: erro inesperado do validador (exit $RC)" ;;
esac

if [[ "$NO_UPLOAD" != "1" && -n "$API_URL" ]]; then
    if [[ ! -f "$REPORT" ]]; then
        log "Relatório JSON não foi gerado; upload ignorado."
        [[ "$STRICT_UPLOAD" == "1" ]] && exit 1
    else
        UPLOAD_PROTO="=https"
        [[ "$ALLOW_HTTP" == "1" ]] && UPLOAD_PROTO="=http,https"
        if curl --fail --silent --show-error --proto "$UPLOAD_PROTO" --tlsv1.2 \
            --max-time 30 -H 'Content-Type: application/json' \
            --data-binary "@$REPORT" "${API_URL%/}/validation" \
            -o "$WORKDIR/upload_response.txt"; then
            log "Relatório enviado para $API_URL"
        else
            log "Falha ao enviar relatório para $API_URL"
            [[ "$STRICT_UPLOAD" == "1" ]] && exit 1
        fi
    fi
fi

exit "$RC"
