<h1 align="center">Validador de Pré-Instalação / Pre-Install Validator</h1>

<div align="center">
  <strong>Decida se a máquina está apta a receber o sistema operacional — antes de instalar.</strong><br>
  <em>Gates críticos, detecção bare-metal, JSON estável, Terraform e ISO bootável.</em><br><br>
  <strong>Decide if a machine is fit to receive the operating system — before installing.</strong><br>
  <em>Critical gates, bare-metal detection, stable JSON, Terraform and bootable ISO.</em>
</div>

<br>

<div align="center">
  <img src="https://img.shields.io/badge/vers%C3%A3o-2.0.0-blue" alt="Versão">
  <img src="https://img.shields.io/badge/version-2.0.0-blue" alt="Version">
  <img src="https://img.shields.io/badge/licen%C3%A7a-MIT-purple" alt="Licença">
  <img src="https://img.shields.io/badge/license-MIT-purple" alt="License">
  <img src="https://img.shields.io/badge/python-3.10%2B-3776AB" alt="Python">
  <a href="https://github.com/Regimarcilio/teste_pc/actions/workflows/ci.yml"><img src="https://github.com/Regimarcilio/teste_pc/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/Regimarcilio/teste_pc/actions/workflows/release.yml"><img src="https://github.com/Regimarcilio/teste_pc/actions/workflows/release.yml/badge.svg" alt="Release"></a>
  <a href="https://github.com/Regimarcilio/teste_pc/actions/workflows/iso.yml"><img src="https://github.com/Regimarcilio/teste_pc/actions/workflows/iso.yml/badge.svg" alt="ISO Build"></a>
</div>

---

## 🇧🇷 Português

### O problema

Instalar um sistema operacional em uma máquina que não atende aos requisitos mínimos gera retrabalho, chamados e hardware subutilizado. Medir isso "no olho" não escala para um laboratório ou um lote de máquinas.

Este projeto entrega um **veredito reproduzível** (`0`/`1`/`2`), um **relatório JSON versionado** (schema 2.0) e três formas de uso:
1. **Linha de comando** — execução local em host ou bare-metal
2. **Terraform** — orquestração remota via SSH (`data "external"`)
3. **ISO bootável** — SystemRescue 13.03 remasterizado com autorun

### O que mudou na 2.0

| Problema na 1.x | Correção na 2.0 |
| --- | --- |
| RAM detectada como `0.0` e máquina aprovada | Cadeia `/proc/meminfo` → sysfs → `dmidecode`, sem retorno antecipado |
| Aprovação por score (4/6 checks passavam) | **Gate crítico**: qualquer falha crítica reprova, independente do score |
| `python -m validator` quebrado | `__main__.py` + console script `validate-preinstall` |
| Bootstrap com URL placeholder e `source` de saída | Download com SHA256 obrigatório, `mktemp`, decisão por exit code |
| Terraform com HCL inválido | `data "external"` + SSH sem root + verificação SHA256 remota |
| ISO que não bootava | Remaster verificado do SystemRescue 13.03 via `sysrescue-customize` |
| README com métricas não verificadas | Números medidos em [`docs/FIELD_REPORT.md`](docs/FIELD_REPORT.md) |

### Requisitos

- **Python 3.10+** (execução a partir do código e desenvolvimento).
- **Linux x86_64** para o binário publicado e para o modo bare-metal.
- **Terraform 1.5+** e OpenSSH para orquestração remota.
- **xorriso + squashfs-tools** (ou Docker) para gerar o ISO.

O modo host também roda em Windows e macOS a partir do código; o binário distribuído é Linux.

### Instalação

#### A partir do código

```bash
git clone https://github.com/Regimarcilio/teste_pc.git
cd teste_pc
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
pip install -e . --no-deps

validate-preinstall --version
```

#### Binário standalone

Baixe o artefato do release (ou gere com `make build`) e confira o checksum:

```bash
sha256sum -c validate-preinstall.sha256
./validate-preinstall --version
```

O binário é um `onefile` do PyInstaller: não exige Python instalado, mas exige glibc compatível (foi construído em Ubuntu 24.04, glibc 2.39). Para alvos mais antigos, gere o binário na distribuição mais antiga que você precisa suportar.

#### Bootstrap seguro

O script baixa (ou usa) o validador, **exige SHA256**, executa e decide pelo código de saída:

```bash
VALIDATOR_SHA256="<sha256 publicado>"
sudo bash scripts/bootstrap_install.sh \
  --url https://exemplo.com/validate-preinstall \
  --sha256 "$VALIDATOR_SHA256"
```

Opções úteis:

```bash
# usar um binário já presente (ex.: /run/validator/validate_preinstall)
sudo bash scripts/bootstrap_install.sh --validator /run/validator/validate_preinstall --sha256 "$SHA"

# apenas verificar download e integridade
bash scripts/bootstrap_install.sh --url https://... --sha256 "$SHA" --dry-run

# enviar o JSON para uma API interna
sudo bash scripts/bootstrap_install.sh --url https://... --sha256 "$SHA" \
  --api-url https://inventario.exemplo.com

# laboratório isolado (HTTP)
sudo bash scripts/bootstrap_install.sh --url http://10.0.0.5/validate-preinstall \
  --sha256 "$SHA" --allow-http
```

O bootstrap **nunca** interpreta a saída do validador como shell: a decisão vem do exit code.

### Uso

```bash
# modo host: máquina com sistema operacional
validate-preinstall

# modo bare-metal: initramfs/USB, sem SO instalado
validate-preinstall --mode baremetal

# JSON para CI/CD
validate-preinstall --json --save report.json

# formato consumido pelo Terraform
validate-preinstall --format terraform-external

# requisitos diferentes
validate-preinstall --min-ram 16 --min-disk 40 --min-cpu 4

# saída limpa para scripts
validate-preinstall --quiet --json
```

#### Códigos de saída

| Código | Significado | Decisão |
| --- | --- | --- |
| `0` | Todos os requisitos críticos atendidos | Instalar |
| `1` | Algum requisito crítico não atendido (ou erro de execução) | Não instalar |
| `2` | Apto, mas com avisos (requisitos recomendados) | Instalar com ressalvas |
| `130` | Interrompido pelo usuário (Ctrl+C) | Abortar |

#### Opções principais

| Opção | Padrão | Descrição |
| --- | --- | --- |
| `--mode {auto,host,baremetal}` | `host` no console script; `baremetal` no binário | Modo de validação |
| `--format {human,json,terraform-external}` | `human` | Formato de saída |
| `--json` | — | Atalho para `--format json` |
| `--save [PATH]` | `validation_report.json` | Salva o relatório JSON |
| `--min-ram GB` | `8` | RAM mínima |
| `--min-disk GB` | `20` | Disco mínimo |
| `--min-cpu N` | `2` | Núcleos físicos mínimos |
| `--path DIR` | `/` | Ponto de montagem (modo host) |
| `--disk-device DEV` | auto | Disco alvo (modo bare-metal) |
| `--skip-optional` | — | Pula MySQL, VS Code e navegador |
| `--quiet` | — | Não imprime a saída humana |

### Regras de aprovação

O veredito **não** é uma média. Cada check tem uma severidade:

| Severidade | Efeito |
| --- | --- |
| `critical` | Falha reprova a máquina (`valid=false`, exit `1`) |
| `warning` | Falha gera aviso (`valid=true`, exit `2`) |
| `info` / `advisory` | Não altera o veredito; aparece no relatório |

Checks críticos no modo host: RAM, disco livre, SO, Python e arquitetura.
No modo bare-metal: RAM, disco total, CPU e arquitetura. UEFI é **advisory** (não reprova). O score 0–100 continua no relatório, mas é apenas informativo.

### Formato JSON (schema 2.0)

```json
{
  "schema_version": "2.0",
  "version": "2.0.0",
  "mode": "baremetal",
  "status": "error",
  "valid": false,
  "score": 64.3,
  "timestamp": "2026-11-29T12:47:44+00:00",
  "checks": {
    "ram": {
      "name": "RAM",
      "passed": false,
      "value": 7.63,
      "required": ">= 8.0 GB",
      "message": "[ERRO] RAM: 7.63 GB (mínimo: 8.0 GB) - insuficiente.",
      "severity": "critical",
      "advisory": false,
      "recommendation": "Aumentar a RAM para pelo menos 8.0 GB (atual: 7.63 GB)."
    }
  },
  "recommendations": ["Aumentar a RAM para pelo menos 8.0 GB (atual: 7.63 GB)."],
  "metadata": {
    "hardware": { "ram_gb": 7.63, "cpu_cores": 2, "disk_gb": 476.95 },
    "detection_errors": []
  }
}
```

O `schema_version` é independente da versão do programa. Consumidores devem checar `schema_version` antes de interpretar campos.

### Terraform

O módulo em [`terraform/`](terraform/) usa `data "external"` para executar [`scripts/remote_validate.sh`](scripts/remote_validate.sh) em cada host. O script:

1. abre SSH com usuário dedicado (padrão `validator`, **não root**);
2. cria um diretório temporário remoto com `mktemp`;
3. copia o binário e confere o SHA256 **no host remoto**;
4. executa em modo bare-metal e devolve JSON plano (todas as chaves string);
5. remove o diretório temporário ao final.

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
# edite pc_ips, ssh_private_key_path e ssh_port
terraform init
terraform plan
terraform apply
```

Saídas: `validation` (por host), `valid_count`, `failed_hosts` e `install_approved`. A política padrão aprova por maioria; use `require_all_valid = true` para exigir 100%. O recurso `terraform_data.install_gate` só existe quando a política é satisfeita — substitua o `local-exec` pelo seu provisionador real.

### ISO bootável

O ISO é um **SystemRescue 13.03 remasterizado** (boot BIOS e UEFI preservados), com o validador em `/opt/validator` e um autorun que executa a validação no boot.

```bash
# requer xorriso + squashfs-tools; ou use --docker
bash scripts/build_iso.sh --docker

# gravar em USB (confira o dispositivo com lsblk antes!)
sudo dd if=dist/validate-preinstall-2.0.0-systemrescue-13.03-amd64.iso \
  of=/dev/sdX bs=4M status=progress oflag=sync
```

Parâmetros opcionais no kernel cmdline:

| Parâmetro | Efeito |
| --- | --- |
| `validator.min_ram=8` | RAM mínima em GB |
| `validator.min_disk=20` | Disco mínimo em GB |
| `validator.min_cpu=2` | Núcleos físicos mínimos |
| `validator.api=https://...` | Envia o JSON para `<api>/validation` |
| `validator.allow_http=1` | Permite HTTP (somente laboratório) |
| `validator.poweroff=1` | Desliga ao final (automação) |

O ISO oficial é verificado por SHA256 antes do remaster; o binário é conferido novamente pelo autorun antes de executar. O relatório fica em `/var/log/validate-preinstall.json`.

**ISO v2.0.0:** `validate-preinstall-2.0.0-systemrescue-13.03-amd64.iso` (1.44 GB, SHA256: `ab65fc2769923d38a7369a24908412ffb26e4a85cafc66ea3539341cad699832`)

### Simulação

A simulação usa o **mesmo motor de regras** da produção, com hardware injetado:

```bash
python3 scripts/simulate_validation.py --pcs 1000 --seed 42 \
  --format json --output dist/simulation.json
```

Perfis: `bom` (55%), `medio` (25%), `baixo` (15%) e `critico` (5%). A semente torna o resultado reproduzível. Métricas medidas em [`docs/FIELD_REPORT.md`](docs/FIELD_REPORT.md).

**Resultado 1.000 PCs (seed 42):** 788 aprovados, 212 reprovados (78,8%), motor 386 ms, processo completo 1,12 s, RSS 18,5 MB.

### Desenvolvimento

```bash
make venv        # cria .venv e instala tudo
make test        # pytest (127 testes)
make coverage    # cobertura (falha abaixo de 85%) — 94,18% branches
make lint        # ruff check + format --check
make security    # bandit + pip-audit
make build       # binário + tarball + sha256
make iso         # ISO via Docker
make sim         # simulação de 1000 PCs
```

Estado atual: **127 testes**, **94,18% de cobertura** de branches, `ruff`, `mypy`, `bandit`, `pip-audit`, `shellcheck` e `terraform validate` limpos.

### Segurança

- Download e execução exigem SHA256; HTTP é recusado por padrão.
- SSH sem root, `BatchMode=yes`, host key configurável e limpeza remota.
- Nenhum `eval`/`source` de conteúdo baixado.
- Entradas validadas por regex; argumentos passados como arrays.
- Relate vulnerabilidades conforme [`SECURITY.md`](SECURITY.md).

### Limitações

- O binário publicado é Linux x86_64; não há build para ARM, Windows ou macOS.
- O modo bare-metal depende de `/proc`, `/sys` e, para alguns campos, `dmidecode` (root). Sem esses dados, o check correspondente falha de forma explícita em vez de inventar um valor.
- Em modo host, "disco" significa **espaço livre** no ponto de montagem; em bare-metal, é o **tamanho total** dos discos detectados.
- O ISO não configura PXE nem instala o SO: ele valida e entrega o relatório. O provisionamento real é responsabilidade da sua automação.
- A imagem do SystemRescue é fixada em 13.03; atualizar exige revisar o hash e revalidar o ISO.

### Estrutura

```text
validator/            motor de validação (models, rules, hardware, checks, engine, report, cli)
scripts/              bootstrap, remote_validate, build_release, build_iso, simulação
terraform/            módulo data.external + gate de instalação
packaging/            spec do PyInstaller, receita do SystemRescue, Dockerfile do ISO
tests/                unitários, CLI, bootstrap, scripts, packaging e Terraform
docs/                 arquitetura, operação, SRS, relatório de campo, plano de negócio
```

### Documentação

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — módulos, fluxo e decisões.
- [`docs/OPERATIONS.md`](docs/OPERATIONS.md) — runbook de uso e troubleshooting.
- [`docs/FIELD_REPORT.md`](docs/FIELD_REPORT.md) — métricas reais e baseline 1.x vs 2.0.
- [`docs/SRS.md`](docs/SRS.md) — especificação de requisitos.
- [`docs/BUSINESS_PLAN.md`](docs/BUSINESS_PLAN.md) — plano de negócio SaaS.
- [`SECURITY.md`](SECURITY.md) — política e modelo de ameaças.
- [`CHANGELOG.md`](CHANGELOG.md) — histórico.

### Licença

MIT — veja [`LICENSE`](LICENSE).

**Autor:** Reginaldo Marcilio · [@Regimarcilio](https://github.com/Regimarcilio)

---

## 🇺🇸 English

### The Problem

Installing an operating system on a machine that doesn't meet minimum requirements creates rework, support tickets, and underutilized hardware. Eyeballing specs doesn't scale for a lab or a batch of machines.

This project delivers a **reproducible verdict** (`0`/`1`/`2`), a **versioned JSON report** (schema 2.0), and three ways to run it:
1. **Command line** — local execution on host or bare-metal
2. **Terraform** — remote orchestration via SSH (`data "external"`)
3. **Bootable ISO** — SystemRescue 13.03 remastered with autorun

### What's New in 2.0

| 1.x Problem | 2.0 Fix |
| --- | --- |
| RAM detected as `0.0` and machine approved | `/proc/meminfo` → sysfs → `dmidecode` chain, no early return |
| Approval by score (4/6 checks passed) | **Critical gate**: any critical failure rejects, regardless of score |
| `python -m validator` broken | `__main__.py` + console script `validate-preinstall` |
| Bootstrap with placeholder URL and `source` output | Download with mandatory SHA256, `mktemp`, decision by exit code |
| Terraform with invalid HCL | `data "external"` + non-root SSH + remote SHA256 verification |
| ISO that wouldn't boot | Verified SystemRescue 13.03 remaster via `sysrescue-customize` |
| README with unverified metrics | Measured numbers in [`docs/FIELD_REPORT.md`](docs/FIELD_REPORT.md) |

### Requirements

- **Python 3.10+** (running from source and development).
- **Linux x86_64** for the published binary and bare-metal mode.
- **Terraform 1.5+** and OpenSSH for remote orchestration.
- **xorriso + squashfs-tools** (or Docker) to build the ISO.

Host mode also runs on Windows and macOS from source; the distributed binary is Linux-only.

### Installation

#### From Source

```bash
git clone https://github.com/Regimarcilio/teste_pc.git
cd teste_pc
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
pip install -e . --no-deps

validate-preinstall --version
```

#### Standalone Binary

Download the release artifact (or build with `make build`) and verify the checksum:

```bash
sha256sum -c validate-preinstall.sha256
./validate-preinstall --version
```

The binary is a PyInstaller `onefile`: no Python required, but needs compatible glibc (built on Ubuntu 24.04, glibc 2.39). For older targets, build the binary on the oldest distro you need to support.

#### Secure Bootstrap

The script downloads (or uses) the validator, **requires SHA256**, executes it, and decides by exit code:

```bash
VALIDATOR_SHA256="<published sha256>"
sudo bash scripts/bootstrap_install.sh \
  --url https://example.com/validate-preinstall \
  --sha256 "$VALIDATOR_SHA256"
```

Useful options:

```bash
# use an existing binary (e.g., /run/validator/validate_preinstall)
sudo bash scripts/bootstrap_install.sh --validator /run/validator/validate_preinstall --sha256 "$SHA"

# only verify download and integrity
bash scripts/bootstrap_install.sh --url https://... --sha256 "$SHA" --dry-run

# send JSON to an internal API
sudo bash scripts/bootstrap_install.sh --url https://... --sha256 "$SHA" \
  --api-url https://inventory.example.com

# isolated lab (HTTP)
sudo bash scripts/bootstrap_install.sh --url http://10.0.0.5/validate-preinstall \
  --sha256 "$SHA" --allow-http
```

The bootstrap **never** interprets validator output as shell: the decision comes from the exit code.

### Usage

```bash
# host mode: machine with an OS
validate-preinstall

# bare-metal mode: initramfs/USB, no OS installed
validate-preinstall --mode baremetal

# JSON for CI/CD
validate-preinstall --json --save report.json

# format consumed by Terraform
validate-preinstall --format terraform-external

# custom requirements
validate-preinstall --min-ram 16 --min-disk 40 --min-cpu 4

# clean output for scripts
validate-preinstall --quiet --json
```

#### Exit Codes

| Code | Meaning | Decision |
| --- | --- | --- |
| `0` | All critical requirements met | Install |
| `1` | Critical requirement not met (or runtime error) | Do not install |
| `2` | Pass with warnings (recommended requirements) | Install with caveats |
| `130` | Interrupted by user (Ctrl+C) | Abort |

#### Main Options

| Option | Default | Description |
| --- | --- | --- |
| `--mode {auto,host,baremetal}` | `host` in console script; `baremetal` in binary | Validation mode |
| `--format {human,json,terraform-external}` | `human` | Output format |
| `--json` | — | Shortcut for `--format json` |
| `--save [PATH]` | `validation_report.json` | Save JSON report |
| `--min-ram GB` | `8` | Minimum RAM |
| `--min-disk GB` | `20` | Minimum disk |
| `--min-cpu N` | `2` | Minimum physical cores |
| `--path DIR` | `/` | Mount point (host mode) |
| `--disk-device DEV` | auto | Target disk (bare-metal mode) |
| `--skip-optional` | — | Skip MySQL, VS Code, browser |
| `--quiet` | — | Suppress human output |

### Approval Rules

The verdict is **not** an average. Each check has a severity:

| Severity | Effect |
| --- | --- |
| `critical` | Failure rejects machine (`valid=false`, exit `1`) |
| `warning` | Failure generates warning (`valid=true`, exit `2`) |
| `info` / `advisory` | Doesn't change verdict; appears in report |

Critical checks in host mode: RAM, free disk, OS, Python, architecture.
In bare-metal mode: RAM, total disk, CPU, architecture. UEFI is **advisory** (doesn't reject). The 0–100 score remains in the report but is informational only.

### JSON Format (schema 2.0)

```json
{
  "schema_version": "2.0",
  "version": "2.0.0",
  "mode": "baremetal",
  "status": "error",
  "valid": false,
  "score": 64.3,
  "timestamp": "2026-11-29T12:47:44+00:00",
  "checks": {
    "ram": {
      "name": "RAM",
      "passed": false,
      "value": 7.63,
      "required": ">= 8.0 GB",
      "message": "[ERROR] RAM: 7.63 GB (minimum: 8.0 GB) - insufficient.",
      "severity": "critical",
      "advisory": false,
      "recommendation": "Increase RAM to at least 8.0 GB (current: 7.63 GB)."
    }
  },
  "recommendations": ["Increase RAM to at least 8.0 GB (current: 7.63 GB)."],
  "metadata": {
    "hardware": { "ram_gb": 7.63, "cpu_cores": 2, "disk_gb": 476.95 },
    "detection_errors": []
  }
}
```

`schema_version` is independent of the program version. Consumers must check `schema_version` before interpreting fields.

### Terraform

The module in [`terraform/`](terraform/) uses `data "external"` to run [`scripts/remote_validate.sh`](scripts/remote_validate.sh) on each host. The script:

1. opens SSH with a dedicated user (default `validator`, **not root**);
2. creates a remote temp directory with `mktemp`;
3. copies the binary and verifies SHA256 **on the remote host**;
4. runs in bare-metal mode and returns flat JSON (all values strings);
5. cleans up the temp directory on exit.

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
# edit pc_ips, ssh_private_key_path and ssh_port
terraform init
terraform plan
terraform apply
```

Outputs: `validation` (per host), `valid_count`, `failed_hosts`, and `install_approved`. Default policy approves by majority; use `require_all_valid = true` for 100%. The `terraform_data.install_gate` resource only exists when the policy is satisfied — replace the `local-exec` with your real provisioner.

### Bootable ISO

The ISO is a **remastered SystemRescue 13.03** (BIOS and UEFI boot preserved), with the validator at `/opt/validator` and an autorun that executes validation on boot.

```bash
# requires xorriso + squashfs-tools; or use --docker
bash scripts/build_iso.sh --docker

# write to USB (verify device with lsblk first!)
sudo dd if=dist/validate-preinstall-2.0.0-systemrescue-13.03-amd64.iso \
  of=/dev/sdX bs=4M status=progress oflag=sync
```

Optional kernel cmdline parameters:

| Parameter | Effect |
| --- | --- |
| `validator.min_ram=8` | Minimum RAM in GB |
| `validator.min_disk=20` | Minimum disk in GB |
| `validator.min_cpu=2` | Minimum physical cores |
| `validator.api=https://...` | Send JSON to `<api>/validation` |
| `validator.allow_http=1` | Allow HTTP (lab only) |
| `validator.poweroff=1` | Power off at end (automation) |

The official ISO is verified by SHA256 before remaster; the binary is verified again by autorun before execution. The report lands at `/var/log/validate-preinstall.json`.

**ISO v2.0.0:** `validate-preinstall-2.0.0-systemrescue-13.03-amd64.iso` (1.44 GB, SHA256: `ab65fc2769923d38a7369a24908412ffb26e4a85cafc66ea3539341cad699832`)

### Simulation

Simulation uses the **same rule engine** as production, with injected hardware:

```bash
python3 scripts/simulate_validation.py --pcs 1000 --seed 42 \
  --format json --output dist/simulation.json
```

Profiles: `good` (55%), `medium` (25%), `low` (15%), `critical` (5%). Seed makes results reproducible. Metrics measured in [`docs/FIELD_REPORT.md`](docs/FIELD_REPORT.md).

**1,000 PCs result (seed 42):** 788 approved, 212 rejected (78.8%), engine 386 ms, full process 1.12 s, RSS 18.5 MB.

### Development

```bash
make venv        # creates .venv and installs everything
make test        # pytest (127 tests)
make coverage    # coverage (fails below 85%) — 94.18% branches
make lint        # ruff check + format --check
make security    # bandit + pip-audit
make build       # binary + tarball + sha256
make iso         # ISO via Docker
make sim         # 1000 PC simulation
```

Current state: **127 tests**, **94.18% branch coverage**, `ruff`, `mypy`, `bandit`, `pip-audit`, `shellcheck`, and `terraform validate` clean.

### Security

- Download and execution require SHA256; HTTP rejected by default.
- SSH non-root, `BatchMode=yes`, configurable host key, remote cleanup.
- No `eval`/`source` of downloaded content.
- Inputs validated by regex; arguments passed as arrays.
- Report vulnerabilities per [`SECURITY.md`](SECURITY.md).

### Limitations

- Published binary is Linux x86_64; no ARM, Windows, or macOS builds.
- Bare-metal mode depends on `/proc`, `/sys`, and for some fields `dmidecode` (root). Without these, the corresponding check fails explicitly rather than inventing a value.
- In host mode, "disk" means **free space** at the mount point; in bare-metal, it's the **total size** of detected disks.
- The ISO doesn't configure PXE or install the OS: it validates and delivers the report. Real provisioning is your automation's responsibility.
- SystemRescue image is pinned to 13.03; updating requires reviewing the hash and revalidating the ISO.

### Structure

```text
validator/            validation engine (models, rules, hardware, checks, engine, report, cli)
scripts/              bootstrap, remote_validate, build_release, build_iso, simulation
terraform/            data.external module + install gate
packaging/            PyInstaller spec, SystemRescue recipe, ISO Dockerfile
tests/                unit, CLI, bootstrap, scripts, packaging, Terraform
docs/                 architecture, operations, SRS, field report, business plan
```

### Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — modules, flow, decisions.
- [`docs/OPERATIONS.md`](docs/OPERATIONS.md) — runbook and troubleshooting.
- [`docs/FIELD_REPORT.md`](docs/FIELD_REPORT.md) — real metrics and 1.x vs 2.0 baseline.
- [`docs/SRS.md`](docs/SRS.md) — requirements specification.
- [`docs/BUSINESS_PLAN.md`](docs/BUSINESS_PLAN.md) — SaaS business plan.
- [`SECURITY.md`](SECURITY.md) — policy and threat model.
- [`CHANGELOG.md`](CHANGELOG.md) — history.

### License

MIT — see [`LICENSE`](LICENSE).

**Author:** Reginaldo Marcilio · [@Regimarcilio](https://github.com/Regimarcilio)

---

## Release v2.0.0

### Artifacts

| Artifact | Size | SHA256 |
| --- | --- | --- |
| `validate-preinstall` (binary) | 8.0 MB | `db308b69c2091998010d83e3b96eff19723f63699c1b3a248988862e2d443470` |
| `validate-preinstall-2.0.0-linux-x86_64.tar.gz` | 7.9 MB | See `.sha256` |
| `validate-preinstall-2.0.0-systemrescue-13.03-amd64.iso` | 1.44 GB | `ab65fc2769923d38a7369a24908412ffb26e4a85cafc66ea3539341cad699832` |

### Verification

```bash
# Binary
sha256sum -c validate-preinstall.sha256
./validate-preinstall --version  # 2.0.0

# ISO
sha256sum -c validate-preinstall-2.0.0-systemrescue-13.03-amd64.iso.sha256
```

### Changelog Highlights

- **Fixed critical false positive**: v1.x approved 7.63 GB RAM as "valid"; v2.0 correctly rejects
- **Critical gates**: any critical failure → exit 1, regardless of score
- **Single engine** for host and bare-metal with injectable checkers
- **Secure bootstrap**: mandatory SHA256, HTTPS only, mktemp, exit-code decision
- **Terraform module**: valid HCL, `data.external`, non-root SSH, remote hash verify
- **Bootable ISO**: SystemRescue 13.03 remaster, BIOS+UEFI, autorun, cmdline params
- **Deterministic simulation**: same rule engine, 1000 PCs in ~386 ms
- **Quality**: 127 tests, 94.18% branch coverage, all linters/security clean

### Full Changelog

See [`CHANGELOG.md`](CHANGELOG.md) for complete details.