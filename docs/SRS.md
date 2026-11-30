# SRS — Especificação de Requisitos de Software

**Projeto:** Validador de Pré-Instalação
**Versão:** 2.0.0
**Data:** 2026-11-29
**Autor:** Reginaldo Marcilio

## 1. Objetivo

Definir os requisitos do validador que decide se uma máquina está apta a
receber o sistema operacional, antes da instalação, com veredito reproduzível
e relatório consumível por automação.

## 2. Escopo

### Incluído

- Validação local em máquina com SO (modo `host`).
- Validação em ambiente de resgate, sem SO (modo `baremetal`).
- Execução remota via SSH orquestrada por Terraform.
- ISO bootável baseado no SystemRescue.
- Relatório JSON versionado e códigos de saída estáveis.
- Bootstrap seguro para download e execução do binário.

### Excluído

- Instalação do sistema operacional.
- Configuração de PXE/DHCP/TFTP.
- Inventário central ou dashboard web.
- Suporte a ARM, Windows ou macOS no binário publicado.
- Assinatura digital de binários/ISO (prevista no roadmap).

## 3. Atores

| Ator | Interesse |
| --- | --- |
| Técnico de campo | Veredito claro antes de instalar |
| Operador de laboratório | Validar lote de máquinas em paralelo |
| Pipeline CI/CD | Exit code e JSON estáveis |
| Gestor | Métricas para decisão de compra/descarte |
| Segurança | Supply chain e menor privilégio |

## 4. Requisitos funcionais

| ID | Requisito | Severidade | Critério de aceite |
| --- | --- | --- | --- |
| RF-001 | Detectar RAM e comparar com o mínimo (padrão 8 GB) | Crítica | RAM < mínimo → `valid=false`, exit `1` |
| RF-002 | Detectar disco: espaço livre (host) ou total (bare-metal), padrão 20 GB | Crítica | Abaixo do mínimo → `valid=false`, exit `1` |
| RF-003 | Detectar arquitetura de 64 bits | Média | 32-bit → aviso, exit `2` |
| RF-004 | Detectar núcleos físicos, padrão 2 | Média | Abaixo → aviso, exit `2` |
| RF-005 | Validar SO no modo host | Crítica | SO fora da matriz → `valid=false` |
| RF-006 | Validar Python >= 3.10 no modo host | Crítica | Versão menor → `valid=false` |
| RF-007 | Detectar UEFI no modo bare-metal | Informativa | Ausência não reprova |
| RF-008 | Detectar software opcional (MySQL, VS Code, navegador) | Informativa | Ausência não altera o veredito |
| RF-009 | Gerar relatório JSON schema `2.0` | Média | `--save` grava arquivo válido |
| RF-010 | Retornar exit code `0`/`1`/`2` | Crítica | Contrato estável e documentado |
| RF-011 | Suportar `--mode auto|host|baremetal` | Média | `auto` resolve sem intervenção |
| RF-012 | Permitir limites via CLI | Média | `--min-ram`, `--min-disk`, `--min-cpu` |
| RF-013 | Bootstrap com verificação SHA256 | Crítica | Hash divergente → exit `1`, sem execução |
| RF-014 | Validação remota via Terraform | Alta | `data.external` retorna JSON plano por host |
| RF-015 | Gerar ISO bootável com autorun | Alta | ISO inicia BIOS/UEFI e grava relatório |
| RF-016 | Simulação determinística | Média | Mesma seed → mesmos resultados |

## 5. Requisitos não funcionais

| ID | Requisito | Meta | Verificação |
| --- | --- | --- | --- |
| RNF-001 | Desempenho local | < 5 s por máquina | Medido: 2,17 s (média, binário) |
| RNF-002 | Portabilidade | Linux x86_64 (binário); host em Windows/macOS via código | CI 3.10–3.12; teste manual |
| RNF-003 | Usabilidade | Uma linha de veredito + recomendações | Revisão de saída |
| RNF-004 | Observabilidade | JSON com `detection_errors` e metadados | Testes de hardware |
| RNF-005 | Manutenibilidade | Cobertura >= 85%, lint limpo | 94,2% e `ruff` limpo |
| RNF-006 | Segurança | SHA256 obrigatório, sem `eval`/`source`, SSH sem root | Testes de bootstrap/scripts |
| RNF-007 | Reprodutibilidade | Schema versionado e simulação por seed | Testes de contrato |
| RNF-008 | Operação offline | Veredito sem rede | Teste em ambiente isolado |

## 6. Regras de negócio

### RN-001 — Gate crítico

Qualquer check de severidade `critical` reprovado invalida a máquina,
independentemente do score ou da quantidade de checks aprovados.

### RN-002 — Mapeamento de severidade

| Severidade | `valid` | `status` | Exit |
| --- | --- | --- | --- |
| `critical` falhou | `false` | `error` | `1` |
| `warning` falhou | `true` | `warning` | `2` |
| `info`/`advisory` falhou | `true` | `success` | `0` |

### RN-003 — Score informativo

O score 0–100 é calculado por peso e severidade, mas não participa da decisão.
Ele existe para tendência e priorização de upgrades.

### RN-004 — Limites padrão

RAM 8 GB, disco 20 GB, CPU 2 núcleos físicos, Python 3.10. Limites são
configuráveis por CLI e pelo Terraform.

### RN-005 — Decisão por exit code

Bootstrap, Terraform e CI decidem exclusivamente pelo exit code. Nenhum
consumidor deve interpretar texto da saída como verdade.

## 7. Casos de uso

### UC-01 — Validar máquina com SO

```gherkin
Dado que a máquina tem SO e Python 3.10+
Quando executo "validate-preinstall --json"
Então recebo um JSON schema 2.0
E o exit code é 0, 1 ou 2 conforme as regras RN-001/RN-002
```

### UC-02 — Validar máquina sem SO

```gherkin
Dado que a máquina bootou pelo ISO de validação
Quando o autorun executa o validador em modo baremetal
Então o relatório é gravado em /var/log/validate-preinstall.json
E a máquina é reprovada se RAM ou disco estiverem abaixo do mínimo
```

### UC-03 — Bootstrap seguro

```gherkin
Dado um binário publicado com SHA256
Quando executo o bootstrap com o hash correto
Então o binário é executado e o exit code é propagado
Quando executo com hash incorreto
Então o binário não é executado e o exit code é 1
```

### UC-04 — Validação em lote

```gherkin
Dado uma lista de hosts acessíveis por SSH com usuário dedicado
Quando executo "terraform apply"
Então cada host recebe o binário verificado
E o output "validation" contém o resultado por host
E "install_approved" reflete a política configurada
```

### UC-05 — Simulação

```gherkin
Dado a seed 42 e 1000 PCs simulados
Quando executo o simulador duas vezes
Então os resultados por PC são idênticos
E a taxa de aprovação é reproduzível
```

## 8. Matriz de rastreabilidade

| Requisito | Implementação | Teste |
| --- | --- | --- |
| RF-001 | `validator/checks.py`, `validator/hardware.py` | `test_hardware.py`, `test_checks.py` |
| RF-002 | `validator/checks.py`, `validator/hardware.py` | `test_hardware.py`, `test_edges.py` |
| RF-003/004 | `validator/checks.py` | `test_checks.py` |
| RF-005/006 | `validator/checks.py` | `test_checks.py`, `test_edges.py` |
| RF-007/008 | `validator/checks.py` | `test_checks.py` |
| RF-009 | `validator/models.py`, `validator/report.py` | `test_report.py` |
| RF-010 | `validator/rules.py`, `validator/cli.py` | `test_rules.py`, `test_cli.py` |
| RF-011/012 | `validator/cli.py`, `validator/engine.py` | `test_cli.py`, `test_edges.py` |
| RF-013 | `scripts/bootstrap_install.sh` | `test_bootstrap.py` |
| RF-014 | `terraform/`, `scripts/remote_validate.sh` | `test_terraform.py`, `test_scripts.py` |
| RF-015 | `packaging/sysrescue/`, `scripts/build_iso.sh` | `test_packaging.py` |
| RF-016 | `scripts/simulate_validation.py` | `test_scripts.py` |

## 9. Riscos

| Risco | Impacto | Mitigação |
| --- | --- | --- |
| Falso positivo por detecção incompleta | Instalar em máquina inadequada | Gate crítico + `detection_errors` + fallbacks |
| Falso negativo por limite rígido | Descartar máquina apta | Limites configuráveis e política de avisos |
| Supply chain do binário | Execução de código malicioso | SHA256 obrigatório e HTTPS |
| SSH em host errado | Validação inválida | Host key verificável e inventário explícito |
| SystemRescue desatualizado | Falha de boot/hardware novo | Versão fixada, hash e checklist de atualização |
| glibc incompatível | Binário não executa | Build na distro mais antiga suportada |

## 10. Roadmap

1. Piloto com 20 máquinas físicas e medição de falsos positivos/negativos.
2. Assinatura do binário e do ISO (cosign/minisign).
3. Build para Windows e ARM.
4. PXE automatizado com o mesmo autorun.
5. Dashboard/API de inventário com histórico.
6. Suporte comercial e SLA (a definir no plano de negócio).
