# Validate-Preinstall SaaS — Pitch Deck

## Slide 1: Title
**Validate-Preinstall**
*O gate de hardware antes da instalação*

**Open Source | Auditável | Zero Vendor Lock-in**

**Autor:** Reginaldo Marcilio  
**Versão:** v2.0.0  
**Data:** 29 de novembro de 2026

---

## Slide 2: O Problema
**Instalar SO em hardware inadequado é o maior pesadelo de TI.**

- Labs e integradores: 10–15 min/máquina só para descobrir que o hardware não suporta
- Retrabalho, chamados, máquinas subutilizadas
- Decisão baseada em "achismo", não em dados
- **Exemplo real (sua base):** v1.x aprovava 7,63 GB RAM como "válido" quando mínimo era 8 GB
- **Custo:** R$ 1.500–2.500 por máquina em retrabalho e risco de SLA

---

## Slide 3: A Solução
**Validate-Preinstall: o único gate de hardware *antes* da instalação.**

- **Validação em 2 segundos** — binário local ou remoto via SSH/Terraform
- **Gate crítico por design:** falha crítica → exit code 1 → instalação **bloqueada**
- **Score 0–100 é apenas informativo** — nunca altera o veredito
- **Três formas de uso:**
  1. Linha de comando: `validate-preinstall --mode baremetal`
  2. Terraform: `data "external"` + SSH sem root + verificação SHA256 remota
  3. ISO bootável: SystemRescue 13.03 com autorun no boot

**Diferenciais que ninguém mais tem:**
1. Gate crítico absoluto (independente do score)
2. Bootstrap seguro (SHA256, HTTPS, mktemp, sem source/eval)
3. ISO SystemRescue remasterizada (BIOS+UEFI, autorun, relatório automático)
4. Terraform module validado (1.9.8, fmt + validate limpos)

**Prova técnica:** 127 testes, 94% cobertura, ruff/mypy/bandit/pip-audit/shellcheck todos limpos.

---

## Slide 4: O Mercado
**Brasil + LatAm, 2026: R$ 2,3 bilhões SAM (Merciano Atendível).**

| Segmento | Oportunidade (Ano 1) |
|---|---|
| **Integradores / VARs** | R$ 1,2 milhão |
| **Provedores de nuvem / borda** | R$ 800 mil |
| **Governo / Educação** | R$ 1,0 milhão |
| **Indústria / Varejo** | R$ 500 mil |

**Modelo de negócio:** Open Core + SaaS
- **Core (GitHub)** — MIT, grátis para sempre
- **SaaS Starter** — R$ 499/mês (1.000 validações/mês)
- **SaaS Professional** — R$ 1.999/mês (10.000 validações/mês)
- **SaaS Enterprise** — R$ 5.999/mês (ilimitado, SLA 99,9%, assinatura de binário)

**Projeção 3 anos:**
- Ano 1: R$ 1,9 milhão ARR
- Ano 2: R$ 7,2 milhões ARR
- Ano 3: R$ 12,0 milhões ARR
- **Break-even operacional:** mês 16
- **LTV/CAC:** 3,6x a 6,5x

---

## Slide 5: Como o Score Funciona (e Por Que Não Deve Ser Usado para Decisão)

| Severidade | Peso no Score | Efeito no Veredito |
|---|---|---|
| `critical` | Alto (ex.: 25 pts por check) | Falha → `valid=false`, `exit 1` |
| `warning` | Médio (ex.: 15 pts por check) | Falha → `valid=true`, `exit 2` |
| `info` / `advisory` | Baixo (ex.: 5 pts por check) | Falha → não altera veredito |

**Exemplos práticos:**
- Tudo OK → score 100, exit 0, valid=true
- RAM insuficiente → score 64.3, exit 1, valid=false *(o score não impede a decisão)*
- Apenas warning CPU → score 87.5, exit 2, valid=true *(apto com avisos)*

**Regra de ouro:** Sempre verifique o `exit code` PRIMEIRO. O score é apenas para relatórios de gestão e tendências.

---

## Slide 5: Arquitetura e Qualidade

**Motor único** (`validator/engine.py`) para host e bare-metal com checkers injetáveis.

**Qualidade comprovada:**
- 127 testes passando
- 94,18% cobertura de branches
- `ruff check` + `format --check`: limpo
- `mypy`: limpo
- `bandit`: 0 issues
- `pip-audit`: 0 vulnerabilidades
- `shellcheck`: limpo em todos os scripts
- `terraform fmt` + `terraform validate`: válido

**Artefatos em `dist/`:**
- `validate-preinstall` (binário 8 MB, ELF 64-bit, glibc 2.39)
- `validate-preinstall-2.0.0-systemrescue-13.03-amd64.iso` (1,44 GB, SHA256: `ab65fc27...`)
- `simulation.json` (1.000 PCs, seed 42: 788 aprovados, 212 reprovados, 78,8%)

---

## Slide 6: O Pedido

**Captando Seed de R$ 1,46 milhão**

**O que os recursos fazem:**
- 63% — equipe (5,5 FTEs no Ano 1)
- 15% — produto (API, dashboard, assinatura, multi-tenant)
- 10% — marketing e vendas
- 12% — reserva operacional

**Marcos para Series A:**
- R$ 100 mil ARR + 3 pilots enterprise + NRR > 100% (12 meses)

**Piloto gratuito:** 20 máquinas, seus dados, seus limites. Se não economizar 10× o custo da assinatura no primeiro mês, cancela.

**"Em 15 minutos já rodamos o piloto nos seus hardware. Quer conversar?"**

---

## Slide 7: Fechamento

**Hoje você gasta 10–15 min/máquina validando no olho e descobre o erro depois.**

**Com o Validate-Preinstall:**
- Validação: 2 segundos
- Gate bloqueia o que não presta
- Relatório JSON assinado vai direto no CMDB

**Em 15 minutos já rodamos o piloto nos seus hardware.**

**Quer conversar?**

---

## Anexo: Script de Apresentação (2min30s)

```
[30s] O problema: instalar SO em hardware inadequado custa caro. O validador velho aprovava 7,63 GB RAM como "ok" quando mínimo era 8 GB. Falso positivo crítico.

[30s] A solução: Validate-Preinstall. Valida em 2 segundos. Gate crítico bloqueia instalação ruim — independente do score. ISO SystemRescue, Terraform module, bootstrap seguro com SHA256. 127 testes, 94% cobertura, todo linter limpo.

[30s] O mercado: R$ 2,3 bi SAM no Brasil/LatAm. Modelo Open Core + SaaS: Starter R$ 499, Professional R$ 1.999, Enterprise R$ 5.999. Projeção de R$ 1,9 mi ARR (Ano 1) → R$ 12 mi (Ano 3). Break-even no mês 16.

[30s] O pedido: captando Seed de R$ 1,46 mi. 63% equipe, 15% produto, 10% marketing, 12% reserva. Marcos: R$ 100 mi ARR + 3 pilots enterprise + NRR > 100% em 12 meses. Piloto gratuito 20 máquinas — se não economizar 10× o custo do mês 1, cancela.

[10s] Fechamento: hoje 10–15 min/máquina. Com a gente: 2 segundos. Em 15 minutos já rodamos o piloto. Quer conversar?
```

---

## Como usar este material

1. **PDF:** Copie o conteúdo para um editor de texto e exporte como PDF, ou use uma ferramenta online de conversão
2. **Apresentação:** Cada slide pode ser uma página no PowerPoint/Keynote
3. **Speaker notes:** Use o "Anexo: Script de Apresentação" como guião de 2min30s
4. **Demo prática:** Tenha o binário pronto: `./validate-preinstall --json --min-ram 8` e `echo $?`

---

*Documento gerado em 29 de novembro de 2026 | Versão 1.0*