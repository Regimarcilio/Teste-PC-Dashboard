# Changelog

Todas as mudanças relevantes deste projeto são documentadas aqui.
Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
e versionamento [SemVer](https://semver.org/lang/pt-BR/).

## [2.0.0] - 2026-11-29

Reescrita de produção: a 1.x aprovava máquinas com hardware insuficiente e não
tinha bootstrap, Terraform ou ISO confiáveis.

### Adicionado

- Motor único de validação para host e bare-metal (`validator/engine.py`).
- Gates críticos: falha crítica reprova independentemente do score.
- Detecção de RAM com fallback `/proc/meminfo` → sysfs → `dmidecode`.
- Detecção de discos `sd*`, `nvme*n*`, `vd*`, `xvd*`, `mmcblk*`, com filtro de
  partições e `loop*`.
- Detecção de UEFI por `/sys/firmware/efi` com fallback `dmidecode`.
- CLI completa (`--mode`, `--format`, `--save`, `--min-ram`, `--min-disk`,
  `--min-cpu`, `--path`, `--disk-device`, `--skip-optional`, `--quiet`,
  `--no-color`, `--version`).
- `python -m validator` e console script `validate-preinstall`.
- Relatório JSON schema `2.0`, com `metadata.detection_errors`.
- Formato `terraform-external` com todos os valores string.
- Bootstrap com SHA256 obrigatório, `mktemp`, HTTPS por padrão e decisão por
  exit code.
- `scripts/remote_validate.sh` para Terraform: SSH sem root, porta
  configurável, verificação SHA256 remota e limpeza.
- Módulo Terraform válido com `data "external"`, política de maioria/100% e
  gate de instalação (`terraform_data`).
- ISO remasterizado do SystemRescue 13.03 com autorun, checksum no boot e
  envio opcional do relatório.
- Simulação determinística usando o mesmo motor de regras.
- CI (lint, testes 3.10–3.12, segurança, shellcheck, Terraform, build),
  workflow de release e workflow manual do ISO.
- `LICENSE`, `SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/OPERATIONS.md` e
  `docs/FIELD_REPORT.md`.

### Alterado

- **BREAKING**: o veredito deixou de ser `score >= 50`. Qualquer falha crítica
  reprova. O score permanece apenas informativo.
- **BREAKING**: schema do relatório passou de campos `_VALIDATION_*` para JSON
  versionado `2.0`.
- Detecção de CPU deduplica `(physical id, core id)` e usa `lscpu` como
  fallback.
- Mensagens e recomendações em pt-BR, ordenadas por severidade.
- README reescrito com números medidos, não estimados.

### Corrigido

- RAM `0.0` com `VALID=true` e exit `0` (falso positivo crítico).
- Disco não detectado quando o dispositivo não era `sda`.
- `python -m validator` falhava por ausência de `__main__.py`.
- Bootstrap usava URL placeholder, `set -e` matava o ramo de rejeição e
  `source` não definia variáveis.
- Terraform com HCL inválido (`triggers` em provisioner, `r.mode`,
  auto-referência).
- ISO que não bootava e instrução `dd` perigosa sem verificação do dispositivo.
- Teste de SO ignorava o arquivo injetado (leitura usava o caminho padrão).

### Removido

- `validator/checker.py`, `validator/validator.py`,
  `validator/terraform_integration.py` (substituídos pelo motor novo).
- `teste_*.py`, `test_workload/`, benchmarks e relatórios não reproduzíveis.
- ISOs antigas quebradas e scripts `create_*_iso.sh`.
- Artefatos binários versionados em `dist/`.

### Segurança

- Download e execução exigem SHA256; HTTP recusado por padrão.
- Nenhum `source`/`eval` de conteúdo baixado.
- SSH com usuário dedicado, `BatchMode=yes` e host key configurável.
- Entradas validadas por regex; argumentos passados como arrays.

### Métricas

- 127 testes, 94,2% de cobertura de branches.
- Binário Linux x86_64 com 8.018.296 bytes.
- Simulação de 1.000 PCs em 386 ms (motor) / 1,12 s (processo completo).
- Detalhes e metodologia em `docs/FIELD_REPORT.md`.

## [1.0.0] - 2026-11-16

> Registro histórico. As métricas originais (20 testes, 95,2% de cobertura)
> não eram reproduzíveis; a suíte real tinha 10 testes e aprovava RAM `0.0`.

### Adicionado

- Detecção bare-metal inicial (`/proc`, `/sys`, `dmidecode`, `lscpu`).
- Executável PyInstaller de ~8 MB.
- Template Terraform (inválido) e script de bootstrap (inseguro).
- Simulação de 20 PCs.
- Exit codes `0`/`1`/`2` e score 0–100.

## [0.1.0] - 2026-11-10

### Adicionado

- Estrutura inicial do projeto.
- `SystemChecker` básico e formatação de testes.
