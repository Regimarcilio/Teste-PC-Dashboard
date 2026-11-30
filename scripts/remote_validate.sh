#!/usr/bin/env bash
# ============================================================
# Terraform external data source helper.
#
# Reads a JSON object from stdin (Terraform `external` contract), copies the
# validator to the remote host over SSH, verifies SHA256 on the remote side,
# runs it in bare-metal mode and prints a flat JSON object of strings.
#
# Security notes:
#  - never uses root by default (ssh_user defaults to "validator");
#  - BatchMode=yes (no password prompts);
#  - port is configurable (default 22);
#  - StrictHostKeyChecking is configurable (default: accept-new);
#  - the remote binary is verified before execution;
#  - the remote temporary directory is removed afterwards.
# ============================================================
set -Eeuo pipefail
umask 077
IFS=$'\n\t'

json_get() {
    local key="$1"
    python3 -c 'import json,sys; print(json.load(sys.stdin).get(sys.argv[1], ""))' "$key"
}

emit_error() {
    local message="$1"
    python3 -c 'import json,sys; print(json.dumps({"valid":"false","status":"error","error":sys.argv[1]}))' "$message"
    exit 0
}

trap 'emit_error "falha inesperada no remote_validate.sh (linha $LINENO)"' ERR

INPUT="$(cat)"
HOST="$(printf '%s' "$INPUT" | json_get host)"
USER_NAME="$(printf '%s' "$INPUT" | json_get user)"
KEY_PATH="$(printf '%s' "$INPUT" | json_get key)"
STRICT="$(printf '%s' "$INPUT" | json_get strict)"
VALIDATOR="$(printf '%s' "$INPUT" | json_get validator)"
MIN_RAM="$(printf '%s' "$INPUT" | json_get min_ram)"
MIN_DISK="$(printf '%s' "$INPUT" | json_get min_disk)"
MIN_CPU="$(printf '%s' "$INPUT" | json_get min_cpu)"
PORT="$(printf '%s' "$INPUT" | json_get port)"

[[ -n "$HOST" ]] || emit_error "host não informado"
[[ "$HOST" =~ ^[A-Za-z0-9._:-]+$ ]] || emit_error "host inválido"
[[ -n "$USER_NAME" ]] || emit_error "usuário SSH não informado"
[[ "$USER_NAME" =~ ^[A-Za-z0-9._-]+$ ]] || emit_error "usuário SSH inválido"
[[ -n "$KEY_PATH" && -f "$KEY_PATH" ]] || emit_error "chave SSH não encontrada: $KEY_PATH"
[[ -n "$VALIDATOR" && -f "$VALIDATOR" ]] || emit_error "validador não encontrado: $VALIDATOR"
[[ "$STRICT" =~ ^(yes|no|accept-new)$ ]] || STRICT="accept-new"
[[ "$MIN_RAM" =~ ^[0-9]+([.][0-9]+)?$ ]] || emit_error "min_ram inválido"
[[ "$MIN_DISK" =~ ^[0-9]+([.][0-9]+)?$ ]] || emit_error "min_disk inválido"
[[ "$MIN_CPU" =~ ^[0-9]+$ ]] || emit_error "min_cpu inválido"
[[ -z "$PORT" || "$PORT" =~ ^[0-9]{1,5}$ ]] || emit_error "porta SSH inválida"
PORT="${PORT:-22}"

SSH_OPTS=(
    -i "$KEY_PATH"
    -p "$PORT"
    -o BatchMode=yes
    -o ConnectTimeout=10
    -o StrictHostKeyChecking="$STRICT"
    -o ServerAliveInterval=15
    -o ServerAliveCountMax=2
)

REMOTE_TMP=""
# shellcheck disable=SC2029  # intentional client-side expansion of validated variables
cleanup_remote() {
    if [[ -n "$REMOTE_TMP" ]]; then
        ssh "${SSH_OPTS[@]}" "$USER_NAME@$HOST" "rm -rf -- '$REMOTE_TMP'" >/dev/null 2>&1 || true
    fi
}
trap cleanup_remote EXIT

REMOTE_TMP="$(ssh "${SSH_OPTS[@]}" "$USER_NAME@$HOST" 'mktemp -d /tmp/validate-preinstall.XXXXXX' 2>/dev/null)" \
    || emit_error "não foi possível conectar via SSH em $USER_NAME@$HOST"

# shellcheck disable=SC2029  # intentional client-side expansion of validated variables
if ! ssh "${SSH_OPTS[@]}" "$USER_NAME@$HOST" "cat > '$REMOTE_TMP/validate_preinstall'" < "$VALIDATOR"; then
    emit_error "falha ao copiar o validador para $HOST"
fi

LOCAL_SHA="$(sha256sum "$VALIDATOR" | awk '{print $1}')"
# shellcheck disable=SC2029  # intentional client-side expansion of validated variables
REMOTE_SHA="$(ssh "${SSH_OPTS[@]}" "$USER_NAME@$HOST" "sha256sum '$REMOTE_TMP/validate_preinstall' | awk '{print \$1}'" 2>/dev/null)" \
    || emit_error "falha ao verificar o SHA256 remoto"
[[ "$LOCAL_SHA" == "$REMOTE_SHA" ]] || emit_error "SHA256 remoto não confere em $HOST"

# shellcheck disable=SC2029  # intentional client-side expansion of validated variables
if OUTPUT="$(ssh "${SSH_OPTS[@]}" "$USER_NAME@$HOST" \
    "chmod 700 '$REMOTE_TMP/validate_preinstall' && '$REMOTE_TMP/validate_preinstall' --mode baremetal --format terraform-external --min-ram '$MIN_RAM' --min-disk '$MIN_DISK' --min-cpu '$MIN_CPU'" 2>/dev/null)"; then
    RC=0
else
    RC=$?
fi

if [[ "$RC" -ne 0 && "$RC" -ne 1 && "$RC" -ne 2 ]]; then
    emit_error "validador remoto falhou com exit $RC em $HOST"
fi

printf '%s' "$OUTPUT" | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
except Exception as exc:
    print(json.dumps({"valid": "false", "status": "error", "error": f"JSON inválido: {exc}"}))
    raise SystemExit(0)
data["host"] = sys.argv[1]
data["exit_code"] = sys.argv[2]
print(json.dumps({key: str(value) for key, value in data.items()}))
' "$HOST" "$RC"
