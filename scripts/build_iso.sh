#!/usr/bin/env bash
# ============================================================
# Gera um ISO bootável de validação a partir do SystemRescue.
#
# O ISO resultante contém:
#   - SystemRescue oficial (boot BIOS + UEFI preservado);
#   - /opt/validator/validate-preinstall (binário + sha256) via SRM;
#   - autorun que executa a validação no boot e grava o relatório;
#   - sysrescue.d/500-validator.yaml (checksum no boot, sem copytoram).
#
# Uso:
#   scripts/build_iso.sh                     # baixa e verifica o ISO oficial
#   scripts/build_iso.sh --iso /caminho/systemrescue-13.03-amd64.iso
#   scripts/build_iso.sh --docker            # executa em container (sem sudo)
#   scripts/build_iso.sh --skip-build        # usa dist/validate-preinstall
#
# Requisitos: xorriso, mksquashfs, curl, sha256sum (ou use --docker).
# ============================================================
set -Eeuo pipefail
umask 022

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SR_VERSION="13.03"
SR_SHA256="b71b98ba6b92145524cb1a72206b9888a59861ad6fb05d127faf618ca0136891"
CUSTOMIZE_URL="https://gitlab.com/systemrescue/systemrescue-sources/-/raw/main/airootfs/usr/share/sysrescue/bin/sysrescue-customize"
CUSTOMIZE_SHA256="93065ceb8d96520d0c9efbd769fecb9fe912d747fb344ef90ac4d23ab2fc62cb"

ISO_PATH=""
OUTPUT=""
WORK_DIR="${TMPDIR:-/tmp}/validate-preinstall-iso"
SKIP_BUILD=0
SKIP_TESTS=0
KEEP_WORK=0
USE_DOCKER=0
IN_DOCKER="${IN_DOCKER:-0}"

usage() {
    sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'
}

while (($#)); do
    case "$1" in
        --iso) ISO_PATH="${2:?--iso exige um caminho}"; shift 2 ;;
        --iso-sha256) SR_SHA256="${2:?--iso-sha256 exige um hash}"; shift 2 ;;
        --output) OUTPUT="${2:?--output exige um caminho}"; shift 2 ;;
        --work-dir) WORK_DIR="${2:?--work-dir exige um caminho}"; shift 2 ;;
        --sr-version) SR_VERSION="${2:?--sr-version exige uma versão}"; shift 2 ;;
        --customize-sha256) CUSTOMIZE_SHA256="${2:?--customize-sha256 exige um hash}"; shift 2 ;;
        --skip-build) SKIP_BUILD=1; shift ;;
        --skip-tests) SKIP_TESTS=1; shift ;;
        --keep-work) KEEP_WORK=1; shift ;;
        --docker) USE_DOCKER=1; shift ;;
        --no-docker) IN_DOCKER=1; shift ;;
        -h|--help) usage; exit 0 ;;
        *) echo "ERRO: argumento desconhecido: $1" >&2; exit 1 ;;
    esac
done

SR_URL="https://fastly-cdn.system-rescue.org/releases/${SR_VERSION}/systemrescue-${SR_VERSION}-amd64.iso"

if [[ "$USE_DOCKER" == "1" && "$IN_DOCKER" != "1" ]]; then
    command -v docker >/dev/null 2>&1 || { echo "ERRO: docker não encontrado" >&2; exit 1; }
    docker build -t validate-preinstall-iso packaging/iso
    args=(--no-docker --work-dir /work/build/iso-work)
    [[ -n "$ISO_PATH" ]] && args+=(--iso "$ISO_PATH")
    [[ -n "$OUTPUT" ]] && args+=(--output "$OUTPUT")
    [[ "$SKIP_BUILD" == "1" ]] && args+=(--skip-build)
    [[ "$SKIP_TESTS" == "1" ]] && args+=(--skip-tests)
    [[ "$KEEP_WORK" == "1" ]] && args+=(--keep-work)
    exec docker run --rm \
        -v "$ROOT:/work" \
        -w /work \
        --user "$(id -u):$(id -g)" \
        -e HOME=/tmp \
        validate-preinstall-iso \
        bash scripts/build_iso.sh "${args[@]}"
fi

for tool in xorriso mksquashfs sha256sum curl; do
    command -v "$tool" >/dev/null 2>&1 || {
        echo "ERRO: $tool não encontrado. Instale xorriso e squashfs-tools, ou use --docker." >&2
        exit 1
    }
done

mkdir -p "$WORK_DIR" dist
WORK_DIR="$(cd "$WORK_DIR" && pwd)"

cleanup() {
    if [[ "$KEEP_WORK" != "1" ]]; then
        rm -rf -- "$WORK_DIR/unpacked" "$WORK_DIR/recipe"
    fi
}
trap cleanup EXIT

# ---------- 1. ISO oficial ----------
if [[ -z "$ISO_PATH" ]]; then
    ISO_PATH="$WORK_DIR/systemrescue-${SR_VERSION}-amd64.iso"
    if [[ ! -f "$ISO_PATH" ]]; then
        echo "-- Baixando SystemRescue ${SR_VERSION} --"
        curl --fail --location --proto '=https' --tlsv1.2 --max-time 1800 \
            -o "$ISO_PATH.part" "$SR_URL"
        mv -- "$ISO_PATH.part" "$ISO_PATH"
    fi
fi
[[ -f "$ISO_PATH" ]] || { echo "ERRO: ISO não encontrado: $ISO_PATH" >&2; exit 1; }

echo "-- Verificando SHA256 do ISO oficial --"
ACTUAL="$(sha256sum "$ISO_PATH" | awk '{print $1}')"
if [[ "$ACTUAL" != "$SR_SHA256" ]]; then
    echo "ERRO: SHA256 do ISO não confere." >&2
    echo "  esperado: $SR_SHA256" >&2
    echo "  obtido:   $ACTUAL" >&2
    exit 1
fi
echo "OK: $ACTUAL"

# ---------- 2. Binário ----------
if [[ ! -x dist/validate-preinstall ]]; then
    if [[ "$SKIP_BUILD" == "1" ]]; then
        echo "ERRO: dist/validate-preinstall ausente (remova --skip-build)" >&2
        exit 1
    fi
    if [[ "$SKIP_TESTS" == "1" ]]; then
        scripts/build_release.sh --skip-tests --no-archive
    else
        scripts/build_release.sh --no-archive
    fi
fi
VERSION="$(sed -n 's/^__version__[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' validator/version.py | head -n 1)"
[[ -n "$VERSION" ]] || { echo "ERRO: não foi possível ler a versão em validator/version.py" >&2; exit 1; }

# ---------- 3. sysrescue-customize (verificado) ----------
CUSTOMIZE="$WORK_DIR/sysrescue-customize"
if [[ ! -f "$CUSTOMIZE" ]]; then
    echo "-- Baixando sysrescue-customize --"
    curl --fail --location --proto '=https' --tlsv1.2 --max-time 120 \
        -o "$CUSTOMIZE.part" "$CUSTOMIZE_URL"
    mv -- "$CUSTOMIZE.part" "$CUSTOMIZE"
fi
ACTUAL="$(sha256sum "$CUSTOMIZE" | awk '{print $1}')"
if [[ "$ACTUAL" != "$CUSTOMIZE_SHA256" ]]; then
    echo "ERRO: SHA256 do sysrescue-customize não confere." >&2
    echo "  esperado: $CUSTOMIZE_SHA256" >&2
    echo "  obtido:   $ACTUAL" >&2
    echo "Se upstream mudou, revise o script e passe --customize-sha256 <novo hash>." >&2
    exit 1
fi

# ---------- 4. Receita ----------
echo "-- Preparando receita --"
rm -rf -- "$WORK_DIR/recipe"
cp -a packaging/sysrescue/recipe "$WORK_DIR/recipe"
install -d -m 755 "$WORK_DIR/recipe/build_into_srm/opt/validator"
install -m 755 dist/validate-preinstall "$WORK_DIR/recipe/build_into_srm/opt/validator/validate-preinstall"
( cd "$WORK_DIR/recipe/build_into_srm/opt/validator" \
    && sha256sum validate-preinstall > validate-preinstall.sha256 \
    && chmod 644 validate-preinstall.sha256 )
chmod 755 "$WORK_DIR/recipe/iso_add/autorun/autorun0"

# ---------- 5. Remaster ----------
if [[ -z "$OUTPUT" ]]; then
    OUTPUT="dist/validate-preinstall-${VERSION}-systemrescue-${SR_VERSION}-amd64.iso"
fi
mkdir -p "$(dirname "$OUTPUT")"
OUTPUT="$(cd "$(dirname "$OUTPUT")" && pwd)/$(basename "$OUTPUT")"
rm -f -- "$OUTPUT"

echo "-- Remasterizando (pode levar alguns minutos) --"
bash "$CUSTOMIZE" --auto \
    --source="$ISO_PATH" \
    --dest="$OUTPUT" \
    --recipe-dir="$WORK_DIR/recipe" \
    --work-dir="$WORK_DIR/unpacked" \
    --overwrite

[[ -f "$OUTPUT" ]] || { echo "ERRO: ISO não gerado" >&2; exit 1; }
( cd "$(dirname "$OUTPUT")" && sha256sum "$(basename "$OUTPUT")" > "$(basename "$OUTPUT").sha256" )

SIZE="$(stat -c '%s' "$OUTPUT" 2>/dev/null || stat -f '%z' "$OUTPUT")"
echo "== ISO gerado =="
echo "Arquivo: $OUTPUT"
echo "Tamanho: $SIZE bytes"
echo "SHA256:  $(awk '{print $1}' "$OUTPUT.sha256")"
echo
echo "Grave em USB com: sudo dd if='$OUTPUT' of=/dev/sdX bs=4M status=progress oflag=sync"
echo "ATENÇÃO: confira o dispositivo em 'lsblk' antes de executar o dd."
