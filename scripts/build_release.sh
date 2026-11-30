#!/usr/bin/env bash
# ============================================================
# Build do executável standalone + pacote de release.
#
# Uso:
#   scripts/build_release.sh            # testes + build + tarball
#   scripts/build_release.sh --skip-tests
#   scripts/build_release.sh --no-archive
#
# Requisitos: Python >= 3.10 com PyInstaller instalado (requirements-dev.txt).
# Saída: dist/validate-preinstall, tarball e arquivos .sha256.
# ============================================================
set -Eeuo pipefail
umask 022

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SKIP_TESTS=0
MAKE_ARCHIVE=1
for arg in "$@"; do
    case "$arg" in
        --skip-tests) SKIP_TESTS=1 ;;
        --no-archive) MAKE_ARCHIVE=0 ;;
        -h|--help)
            sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
            exit 0
            ;;
        *)
            echo "ERRO: argumento desconhecido: $arg" >&2
            exit 1
            ;;
    esac
done

PYTHON="${PYTHON:-python3}"
command -v "$PYTHON" >/dev/null 2>&1 || { echo "ERRO: $PYTHON não encontrado" >&2; exit 1; }

"$PYTHON" -c 'import PyInstaller' 2>/dev/null || {
    echo "ERRO: PyInstaller não instalado. Rode: $PYTHON -m pip install -r requirements-dev.txt" >&2
    exit 1
}

VERSION="$("$PYTHON" -c 'from validator.version import __version__; print(__version__)')"
ARCH="$(uname -m)"
echo "== Build validate-preinstall ${VERSION} (${ARCH}) =="

if [[ "$SKIP_TESTS" != "1" ]]; then
    echo "-- Testes --"
    "$PYTHON" -m pytest -q
fi

echo "-- Limpando artefatos --"
rm -rf build/pyinstaller dist/validate-preinstall
mkdir -p dist

echo "-- PyInstaller --"
"$PYTHON" -m PyInstaller packaging/validate_preinstall.spec \
    --distpath dist \
    --workpath build/pyinstaller \
    --noconfirm \
    --log-level WARN

BIN="dist/validate-preinstall"
[[ -x "$BIN" ]] || { echo "ERRO: binário não gerado" >&2; exit 1; }

echo "-- Smoke test (ambiente mínimo) --"
env -i PATH=/usr/bin:/bin "$BIN" --version
env -i PATH=/usr/bin:/bin "$BIN" --mode baremetal --format terraform-external \
    --min-ram 0 --min-disk 0 --min-cpu 0 >/dev/null
echo "OK: binário executa sem o venv/PYTHONPATH"

if command -v ldd >/dev/null 2>&1; then
    if ldd "$BIN" | grep -q 'libpython'; then
        echo "ERRO: binário linkado dinamicamente com libpython" >&2
        exit 1
    fi
fi

SIZE="$(stat -c '%s' "$BIN" 2>/dev/null || stat -f '%z' "$BIN")"
echo "-- Tamanho: $SIZE bytes --"

( cd dist && sha256sum "validate-preinstall" > "validate-preinstall.sha256" )

if [[ "$MAKE_ARCHIVE" == "1" ]]; then
    NAME="validate-preinstall-${VERSION}-linux-${ARCH}"
    STAGE="$(mktemp -d "${TMPDIR:-/tmp}/release.XXXXXX")"
    trap 'rm -rf -- "$STAGE"' EXIT
    mkdir -p "$STAGE/$NAME"
    cp "$BIN" "$STAGE/$NAME/"
    cp LICENSE README.md SECURITY.md "$STAGE/$NAME/"
    tar -C "$STAGE" -czf "dist/${NAME}.tar.gz" "$NAME"
    ( cd dist && sha256sum "${NAME}.tar.gz" > "${NAME}.tar.gz.sha256" )
    echo "-- Pacote: dist/${NAME}.tar.gz --"
fi

echo "== Concluído =="
ls -lh dist
