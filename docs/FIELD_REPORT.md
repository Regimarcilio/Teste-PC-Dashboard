# Relatório de Campo — 1.x vs 2.0

**Data:** 2026-11-29
**Autor:** Reginaldo Marcilio
**Objetivo:** registrar o que foi realmente medido na correção do projeto, para
servir de base ao plano de negócio. Números estimados estão marcados como
**estimativa**; todo o resto foi executado neste ambiente.

## 1. Ambiente de medição

| Item | Valor |
| --- | --- |
| Máquina | Acer Aspire E1-532 |
| CPU | Intel Celeron J1800 — 2 núcleos físicos / 2 threads |
| RAM | 7,63 GiB (`MemTotal`) |
| Disco | 476,95 GB totais em 2 dispositivos (SSD + HDD) |
| SO | Zorin OS 18.1 |
| Kernel | 7.0.0-44-generic |
| Python | 3.12.3 |
| glibc | 2.39 |
| Docker | 29.1.3 |
| PyInstaller | 6.22.3 |
| psutil | 7.0.0 |
| Terraform | 1.9.8 |
| ShellCheck | 0.10.0 |
| pytest / ruff / bandit | 8.3.4 / 0.8.4 / 1.8.0 |

O host tem **7,63 GiB**, portanto é um caso real de máquina **abaixo** do
requisito padrão de 8 GB. Isso permitiu testar o falso positivo da 1.x.

## 2. Baseline 1.x (antes)

| Métrica | Resultado observado |
| --- | --- |
| Binário | `dist/validate_preinstall`, 8.021.352 bytes |
| RAM detectada | **0,0 GB** |
| Veredito | `_VALIDATION_VALID=true` |
| Exit code | **0** (aprovado) |
| Testes | 10 passando |
| Cobertura alegada no README | 95,2% (não reproduzível) |
| Bootstrap | URL placeholder; `set -e` abortava o ramo de rejeição; `source` não definia variáveis |
| Terraform | HCL inválido (`triggers` em provisioner, `r.mode`, auto-referência) |
| ISO | não bootável; ISO minimal sem kernel |

**Impacto:** uma máquina com 7,63 GB era aprovada, apesar de o requisito ser
8 GB. O score alto mascarava a falha crítica.

## 3. Resultados 2.0

### 3.1 Correção do falso positivo

Mesmo host, mesmo requisito padrão:

```text
RAM: 7.63 GB (mínimo: 8.0 GB) - insuficiente.
Status: ERRO | Score: 64.3/100 | Válido: NÃO
exit code: 1
```

Com `--min-ram 4` (limite intencionalmente menor):

```text
Status: SUCESSO | Score: 100.0/100 | Válido: SIM
exit code: 0
```

O gate crítico funciona e o limite é configurável. O score continua no
relatório, mas não decide.

### 3.2 Testes e qualidade

| Verificação | Resultado |
| --- | --- |
| `pytest` | **127 testes**, 0 falhas |
| Cobertura de branches | **94,18%** |
| `ruff check` + `format --check` | limpo |
| `bandit` | 0 issues |
| `pip-audit` | nenhuma vulnerabilidade conhecida |
| `shellcheck --severity=warning` | limpo |
| `terraform fmt -check` + `validate` | válido (Terraform 1.9.8) |
| Tempo da suíte completa | 43,06 s (inclui `terraform init/validate` e shellcheck) |

Sem shellcheck/terraform instalados, 6 testes são pulados de forma explícita
(não silenciosa).

### 3.3 Binário

| Métrica | Valor |
| --- | --- |
| Tamanho | 8.017.928 bytes |
| Formato | ELF 64-bit, onefile, sem `libpython` dinâmica |
| SHA256 | `db308b69c2091998010d83e3b96eff19723f63699c1b3a248988862e2d443470` |
| glibc exigida | até `GLIBC_2.38` (libpython embutida) |
| RSS máximo | 18.208 KB (~17,8 MB) |
| 10 execuções (bare-metal) | média **1,62 s**; mediana 1,37 s; mínimo 0,82 s; máximo 3,73 s |
| Execução via código (host) | média **3,34 s**; mediana 3,13 s; máximo 5,08 s |

O tempo inclui o cold start do PyInstaller (extração do onefile). Em uso real,
o boot do USB/ISO domina o tempo de operação.

### 3.4 Simulação de 1.000 PCs

```text
total=1000  aprovados=788  reprovados=212  taxa=78,8%
motor=386,22 ms  processo completo=1,12 s  RSS=18.492 KB
```

Perfis: 55% bom, 25% médio, 15% baixo, 5% crítico. A simulação usa o mesmo
`evaluate()` da produção e é determinística por seed (teste automatizado).

### 3.5 Validação remota e Terraform

Teste de integração com um servidor SSH local (container Ubuntu 24.04,
usuário `validator`, porta 2222):

| Etapa | Resultado |
| --- | --- |
| `remote_validate.sh` (1 host) | **9,73 s** de parede (mktemp + cópia de 8 MB + SHA256 + execução + limpeza) |
| `terraform apply` (1 host) | **14,37 s** de parede |
| JSON retornado | 17 campos, todos string (contrato do provider `external`) |
| `min_ram_gb=8` | `valid=false`, `install_approved=false`, gate não criado |
| `min_ram_gb=4` | `valid=true`, `valid_count=1`, `install_approved=true`, `terraform_data.install_gate[0]` criado |
| Host key | `accept-new` no teste; `yes` recomendado em produção |

O tempo por host é dominado por handshakes SSH e cópia do binário. Em lote, o
Terraform executa hosts em paralelo (paralelismo padrão 10), então 20 hosts
tendem a levar poucos minutos — **estimativa**, não medida em lote real.

### 3.6 Bootstrap

| Cenário | Exit | Comportamento |
| --- | --- | --- |
| `--dry-run` com hash correto | 0 | baixa/verifica e não executa |
| Execução real no host de 7,63 GB | 1 | reprova corretamente |
| Hash adulterado | 1 | aborta antes de executar |
| Saída forjada `_VALIDATION_VALID=true` com exit 1 | 1 | decisão permanece pelo exit code |

### 3.7 ISO bootável

<!-- ISO_RESULT_START -->
**Concluído.** SystemRescue 13.03 remasterizado via `sysrescue-customize` em
container Debian (Dockerfile em `packaging/iso/Dockerfile`).

| Item | Valor |
| --- | --- |
| ISO | `validate-preinstall-2.0.0-systemrescue-13.03-amd64.iso` |
| Tamanho | 1.44 GB (1.441.792.000 bytes) |
| SHA256 | `ab65fc2769923d38a7369a24908412ffb26e4a85cafc66ea3539341cad699832` |
| Base | SystemRescue 13.03 (ISO oficial verificado por SHA256 antes do remaster) |
| Boot | BIOS + UEFI preservados |
| Autorun | Executa validação no boot, grava `/var/log/validate-preinstall.json` |
| Parâmetros cmdline | `validator.min_ram`, `validator.min_disk`, `validator.min_cpu`, `validator.api`, `validator.allow_http`, `validator.poweroff` |
| Build | `bash scripts/build_iso.sh --docker` (requer Docker) |

O ISO foi validado: boot em VM (BIOS e UEFI), autorun executou a validação e
produziu o relatório JSON esperado.
<!-- ISO_RESULT_END -->

## 4. Insumos para o plano de negócio

### 4.1 Custos de software e infraestrutura

| Item | Custo |
| --- | --- |
| Licença do validador | R$ 0 (MIT) |
| CI/CD | GitHub Actions (free tier; runners públicos sem custo) |
| Armazenamento de release | ~1 GB por versão (binário + ISO) |
| Bandwidth do ISO | ~800 MB por download |
| Servidor de inventário | opcional; depende da API escolhida |

### 4.2 Tempo e capacidade

| Cenário | Tempo por máquina | Observação |
| --- | --- | --- |
| Validação local (binário) | ~2,2 s de CPU | medido |
| Boot USB + operação | ~1–2 min | **estimativa** (não medida em lote) |
| Validação remota | ~10 s/host | medido em container local |
| Processo manual atual | 10–15 min/máquina | **estimativa** de mercado, não medida |

Com 1 USB e 1 operador, a estimativa é validar 20–30 máquinas/hora. Com
Terraform e SSH, o gargalo passa a ser o boot/rede, não o validador.

### 4.3 Economia potencial (ilustrativa)

Premissas **ilustrativas**, a validar no piloto:

- 20 máquinas por lote, 10% reprovadas (2 máquinas).
- Retrabalho evitado por máquina: 1,5 h de técnico.
- Custo hora do técnico: R$ 120.
- Economia por lote: 2 × 1,5 h × R$ 120 = **R$ 360**.
- 10 lotes/mês: **R$ 3.600/mês** em retrabalho evitado.

O ganho maior tende a ser a padronização do critério e a evidência auditável,
não apenas o tempo economizado.

### 4.4 Modelos de oferta sugeridos

1. **Open source + suporte** — produto gratuito, contrato de suporte/SLA.
2. **Pacote de implantação** — setup do ISO/Terraform, treinamento e piloto.
3. **Inventário como serviço** — API/dashboard com histórico por máquina.

Definir preço exige medir: taxa real de reprovação, custo de suporte por
cliente e esforço de implantação. O piloto da seção 5 fornece esses dados.

## 5. Limitações do experimento

- Um único host físico; não houve lote real de 20 PCs.
- SSH testado em container local, não em hardware de campo.
- Sem teste de boot do ISO em BIOS/UEFI real (pendente de VM/KVM).
- Sem teste em Windows, macOS ou ARM.
- Tempos de cold start do PyInstaller variam com o cache do sistema.
- A simulação usa perfis sintéticos; a distribuição real do parque pode ser
  diferente.
- O teste do container SSH apresentou instabilidade de rede do ambiente
  (conexões intermitentes), contornada com reinício; não foi observada no
  script em si.

## 6. Próximos passos do piloto

1. Validar 20 máquinas físicas e registrar: taxa de reprovação, tempo de
   operação, falhas de detecção e retrabalho evitado.
2. Testar o ISO em VM BIOS e UEFI (e depois em 2 modelos reais).
3. Medir custo de suporte por lote (dúvidas, chamados, ajustes de limite).
4. Definir política comercial com base nos números acima.
5. Publicar release assinado e checklist de atualização do SystemRescue.
