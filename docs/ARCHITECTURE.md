# Arquitetura

## Objetivo

Produzir um veredito confiável sobre a aptidão de uma máquina antes da
instalação do sistema operacional, com o mesmo motor de regras em três canais:

1. execução local em uma máquina com SO (modo `host`);
2. execução em initramfs/USB sem SO (modo `baremetal`);
3. execução remota orquestrada por Terraform (SSH + `data "external"`).

O contrato público é o **exit code** e o **JSON schema 2.0**. O score é
informativo e não decide nada.

## Módulos

```mermaid
flowchart LR
    CLI[cli.py] --> ENG[engine.py]
    ENG --> HW[hardware.py]
    ENG --> HC[checks.py]
    HC --> RULES[rules.py]
    ENG --> RULES
    RULES --> MODELS[models.py]
    MODELS --> REP[report.py]
    REP --> CLI
```

| Módulo | Responsabilidade |
| --- | --- |
| `models.py` | Dataclasses `CheckResult` e `ValidationReport`; `SCHEMA_VERSION` |
| `rules.py` | `Requirements` e `evaluate()`: gates críticos, status, exit code, score, recomendações |
| `hardware.py` | Detecção física: RAM, CPU, discos, arquitetura, BIOS/UEFI |
| `checks.py` | `HostChecker` (SO, Python, espaço livre, opcionais) e `BaremetalChecker` (disco total, UEFI) |
| `engine.py` | Resolve o modo (`auto`) e orquestra detecção + checks + avaliação |
| `report.py` | Formatação humana, JSON e `terraform-external`; escrita atômica |
| `cli.py` | Argumentos, formatos, `--save`, códigos de saída |

## Fluxo

```mermaid
sequenceDiagram
    participant U as Operador/CI
    participant CLI
    participant ENG as engine
    participant HW as hardware
    participant CH as checks
    participant R as rules

    U->>CLI: validate-preinstall --mode baremetal --json
    CLI->>ENG: run_validation(mode, requirements)
    ENG->>ENG: resolve_mode()
    ENG->>HW: detect_hardware(disk_device)
    HW-->>ENG: HardwareSpec (+ errors)
    ENG->>CH: collect()
    CH-->>ENG: dict[str, CheckResult]
    ENG->>R: evaluate(checks, requirements)
    R-->>ENG: ValidationReport (valid, status, exit_code)
    ENG-->>CLI: report
    CLI-->>U: JSON + exit code
```

## Regras de decisão

`evaluate()` aplica, nesta ordem:

1. **Gate crítico**: se qualquer check `critical` não passou → `valid=false`,
   `status="error"`, `exit_code=1`.
2. **Avisos**: se algum check `warning` não passou → `valid=true`,
   `status="warning"`, `exit_code=2`.
3. **Sucesso**: caso contrário → `valid=true`, `status="success"`, `exit_code=0`.

Checks `info` e `advisory` nunca alteram o veredito. O score é calculado por
peso/severidade apenas para leitura humana e tendências; ele **não** compensa
uma falha crítica.

### Matriz de checks

| Check | Host | Bare-metal | Severidade |
| --- | --- | --- | --- |
| RAM | sim | sim | critical |
| Disco | espaço livre no `--path` | tamanho total dos discos | critical |
| SO | sim | — | critical |
| Python | sim | — | critical |
| CPU | sim | sim | warning |
| Arquitetura | sim | sim | warning |
| UEFI | — | sim | info/advisory |
| Tipo de disco | — | sim | info/advisory |
| MySQL / VS Code / navegador | sim (opcional) | — | info |

## Detecção de hardware

### RAM

Ordem: `/proc/meminfo` (`MemTotal`) → `sysfs`
(`/sys/devices/system/memory`) → `dmidecode -t memory`.

Cada etapa só retorna se produzir um valor plausível (> 0). Se todas falharem,
o resultado é `0.0` **com erro registrado** em `metadata.detection_errors`; o
check crítico então reprova a máquina. Isso corrige o bug da 1.x, que retornava
`0.0` e ainda aprovava.

### CPU

`/proc/cpuinfo` com deduplicação por `(physical id, core id)`; fallback para
`lscpu -p=Core,Socket`; fallback final para `os.cpu_count()` (marcado como
estimativa, com erro registrado).

### Discos

Varredura de `/sys/block` com filtro de dispositivos físicos:
`sd*`, `nvme*n*`, `vd*`, `xvd*`, `mmcblk*`. Partições e `loop*` são ignorados.
O tipo (SSD/HDD) vem de `queue/rotational`; quando ausente, fica `unknown`
(advisory). `--disk-device` restringe a medição a um disco específico.

### UEFI / BIOS

UEFI é detectado por `/sys/firmware/efi`; fallback para
`dmidecode -t bios` procurando "UEFI". Ausência de UEFI é **advisory**: a
máquina pode instalar em modo BIOS legado.

### SO (modo host)

`/etc/os-release` com tabela de versões mínimas (Ubuntu 20.04+, Debian 11+,
Fedora 32+, etc.). Windows usa `platform.release()`/`version()`; macOS usa
`platform.mac_ver()`. SO desconhecido reprova com mensagem explícita.

## Contratos

### Exit codes

| Código | Origem |
| --- | --- |
| `0` | `ValidationReport.exit_code` |
| `1` | falha crítica, erro de execução ou falha ao salvar relatório |
| `2` | aviso |
| `130` | `KeyboardInterrupt` |

### JSON

`ValidationReport.to_dict()` é a única fonte do JSON. `schema_version="2.0"`
é independente de `version` (versão do programa). Campos numéricos de hardware
são floats; no formato `terraform-external` **todos** os valores são
convertidos para string, porque o provider `external` exige um mapa de strings.

### Bootstrap

O contrato é exclusivamente o exit code do binário. O script não faz `source`,
não usa `eval` e não interpreta linhas como `_VALIDATION_VALID=true`.

## Segurança

- **Supply chain**: SHA256 obrigatório no bootstrap e no ISO; HTTP recusado por
  padrão; `curl`/`wget` com `--proto`/`--https-only`.
- **SSH**: usuário dedicado, `BatchMode=yes`, host key configurável, cópia para
  `mktemp`, verificação de hash no destino e limpeza via `trap`.
- **Entradas**: host, usuário, porta e limites validados por regex; argumentos
  passados como arrays, sem interpolação em shell remoto.
- **Privilégios**: o validador não precisa de root no modo host; no bare-metal,
  `dmidecode` pode exigir root, mas há fallback por `/proc` e `/sys`.

## Decisões (ADRs resumidos)

| Decisão | Motivo | Trade-off |
| --- | --- | --- |
| Gate crítico em vez de score | Evitar falso positivo com hardware insuficiente | Máquina com 1 falha crítica é reprovada mesmo com score alto |
| Motor único host/bare-metal | Uma regra, dois coletores | Checks específicos de SO não existem em bare-metal |
| `data "external"` no Terraform | Sem provider customizado; fácil de auditar | Uma conexão SSH por host e serialização em string |
| SystemRescue remasterizado | Boot BIOS/UEFI confiável e ferramentas de resgate | ISO maior (~800 MB) e versão fixada |
| Sem instalação automática do SO | O validador decide; instalar é responsabilidade do provisionador | Requer integração adicional (PXE/Ansible/imagem) |

## Limitações conhecidas

- Detecção bare-metal é Linux-only.
- `dmidecode` pode falhar sem root; o erro é registrado e os fallbacks cobrem
  os casos comuns.
- O binário é vinculado à glibc da máquina de build.
- O ISO não é assinado; a integridade é garantida por SHA256 publicado.
