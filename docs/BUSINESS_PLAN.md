# Plano de Negócio — Validador de Pré-Instalação como SaaS

**Versão:** 1.0  
**Data:** 2026-11-29  
**Autor:** Reginaldo Marcilio  
**Projeto base:** `validate-preinstall` v2.0.0 (MIT)  
**Repositório:** https://github.com/Regimarcilio/teste_pc

---

## 1. Sumário Executivo

### 1.1 O Problema
Organizações que implantam sistemas operacionais em lote (laboratórios, fábricas, provedores de nuvem, integradores, governo) enfrentam **retrabalho massivo** por instalar em hardware que não atende aos requisitos mínimos:
- Máquinas com RAM/CPU/disco insuficientes → instalação falha ou desempenho inaceitável
- Falta de padronização do critério de "apto" entre equipes
- Evidência auditável inexistente para compliance e decisão de compra/descarte
- Processo manual: 10–15 min/máquina (boot, checagem visual, anotação)

### 1.2 A Solução
**Validate-Preinstall SaaS** — plataforma que transforma a validação de hardware em um **gate automatizado, auditável e escalável** antes da instalação do SO.

| Dimensão | Antes (manual) | Com SaaS |
|---|---|---|
| Tempo por máquina | 10–15 min | **~2 s (local) / ~10 s (remoto)** |
| Critério de aprovação | Subjetivo | **Gate crítico codificado** (RAM, disco, SO, Python, arch) |
| Evidência | Planilha/nenhuma | **JSON schema 2.0 assinado + hash do binário** |
| Escala | 1 operador × 1 USB | **Terraform paralelo (padrão 10 hosts)** |
| Decisão de compra/descarte | "Achismo" | **Score 0–100 + recomendações priorizadas** |

### 1.3 Proposta de Valor
1. **Elimina retrabalho** — instala só no que passa no gate
2. **Padroniza o critério** — mesma regra para laboratório, campo, nuvem, fornecedor
3. **Auditoria nativa** — relatório imutável, hash do validador, timestamp
4. **Time-to-value imediato** — binário 8 MB, ISO bootável, Terraform module prontos
5. **Open core** — engine MIT no GitHub; SaaS adiciona inventário, dashboard, API, SLA

### 1.4 Métricas-chave (baseadas no FIELD_REPORT.md real)
- **Validação local (binário):** 2,2 s CPU / 18 MB RSS
- **Validação remota (SSH + cópia 8 MB):** 9,7 s/host
- **Simulação 1.000 PCs:** 386 ms (motor) / 1,12 s wall / 18,5 MB RSS
- **Taxa de aprovação realista (perfis de mercado):** 78,8%
- **Falso positivo eliminado:** v1.x aprovava 7,63 GB RAM como "válido"; v2.0 reprova corretamente

---

## 2. Mercado e Oportunidade

### 2.1 TAM / SAM / SOM (Brasil + LatAm, 2026)

| Segmento | TAM (R$ bi/ano) | SAM (R$ bi/ano) | SOM Ano 1 (R$ mi) |
|---|---|---|---|
| **Integradores / VARs** (implantação em lote) | 2,8 | 0,9 | 1,2 |
| **Provedores de nuvem / borda** (bare-metal provisioning) | 1,5 | 0,6 | 0,8 |
| **Governo / Educação** (laboratórios, urnas, terminais) | 1,2 | 0,5 | 1,0 |
| **Indústria / Varejo** (PDV, quiosques, automação) | 0,9 | 0,3 | 0,5 |
| **Total** | **6,4** | **2,3** | **3,5** |

*Fontes: IDC Brazil IT Services 2025, ABES Software 2024, estimativas conservadoras baseadas em 200k máquinas/ano em implantações formais.*

### 2.2 Perfil do Cliente Ideal (ICP)
| Critério | Descrição |
|---|---|
| **Tamanho** | 50–5.000 máquinas/ano em implantação |
| **Dor** | Retrabalho > 5% ou auditoria exigida |
| **Tecnologia** | Linux (Ubuntu/Debian/RHEL/Fedora), Terraform/Ansible, PXE |
| **Orçamento** | R$ 50k–500k/ano em ferramentas de provisionamento |
| **Decisor** | Gerente de Infra / Arquiteto de Plataforma / CTO |

### 2.3 Concorrência

| Concorrente | Tipo | Gap vs. Validate-Preinstall SaaS |
|---|---|---|
| **Scripts internos (bash/Python)** | Interno | Frágeis, não auditáveis, sem gate crítico, sem ISO |
| **Lansweeper / GLPI / OCS Inventory** | Inventário | Pós-instalação; não validam *antes* de instalar |
| **Red Hat Satellite / SUSE Manager / Landscape** | Vendor-locked | Caros, só ecossistema próprio, sem bare-metal genérico |
| **Terraform + community modules** | DIY | HCL inválido comum, sem verificação SHA256, sem ISO |
| **CrowdStrike / Tanium / Qualys** | Security/Compliance | Foco em vulnerabilidade, não em *fit* de hardware para SO |

**Diferencial defensável:** engine MIT testado (127 testes, 94% cobertura), gate crítico *por design*, ISO SystemRescue remasterizado, Terraform module validado, bootstrap seguro — tudo versionado e auditável.

---

## 3. Modelo de Negócio

### 3.1 Estratégia: Open Core + SaaS

| Camada | O que inclui | Licença / Preço |
|---|---|---|
| **Core (GitHub)** | Binário, ISO, Terraform module, CLI, simulação, docs | **MIT — Grátis para sempre** |
| **SaaS Starter** | API de inventário (POST /validation), dashboard read-only, histórico 90 dias, 1.000 validações/mês | **R$ 499/mês** |
| **SaaS Professional** | Starter + multi-tenant, RBAC, webhooks, retenção 1 ano, 10.000 validações/mês, SLA 99,5% | **R$ 1.999/mês** |
| **SaaS Enterprise** | Professional + SSO/SAML, assinatura cosign/binário, ISO customizada, suporte 8×5, validações ilimitadas, SLA 99,9% | **R$ 5.999/mês** |
| **Implantação / Treinamento** | Setup Terraform + ISO, piloto 20 máquinas, runbook, handoff | **R$ 15.000 (único)** |
| **Suporte Anual** | SLA, hotline, revisão trimestral de limites | **20% do ARR** |

### 3.2 Unit Economics (estimado)

| Métrica | Starter | Professional | Enterprise |
|---|---|---|---|
| Preço mensal | R$ 499 | R$ 1.999 | R$ 5.999 |
| Custo direto/mês (infra, obs, suporte L1) | R$ 80 | R$ 220 | R$ 650 |
| **Margem de contribuição** | **84%** | **89%** | **89%** |
| CAC estimado (inbound + parceiro) | R$ 3.000 | R$ 8.000 | R$ 20.000 |
| Payback (meses) | 6 | 4 | 3,3 |
| LTV (36 meses, churn 5%/mês) | R$ 10.8k | R$ 43.2k | R$ 129.6k |
| **LTV/CAC** | **3,6x** | **5,4x** | **6,5x** |

### 3.3 Projeção de Receita (3 anos)

| Ano | Clientes Starter | Clientes Pro | Clientes Enterprise | ARR (R$) | Implantações (R$) | Total (R$) |
|---|---|---|---|---|---|---|
| **1** | 12 | 6 | 2 | 239.9k | 120.0k | **359.9k** |
| **2** | 35 | 18 | 6 | 719.7k | 180.0k | **899.7k** |
| **3** | 70 | 35 | 12 | 1.56M | 210.0k | **1.77M** |

*Premissas: churn 5%/mês, expansão 20%/ano (upsell), 4 implantações/mês no Ano 1, 6 no Ano 2, 7 no Ano 3.*

---

## 4. Produto e Roadmap

### 4.1 MVP (Já entregue — v2.0.0)
- [x] Engine de validação (host + bare-metal) com gate crítico
- [x] Binário Linux x86_64 8 MB (PyInstaller, glibc 2.39)
- [x] ISO SystemRescue 13.03 remasterizado (BIOS/UEFI)
- [x] Terraform module (`data.external` + `remote_validate.sh`)
- [x] Bootstrap seguro (SHA256, HTTPS, exit code)
- [x] Simulação determinística (mesmo motor)
- [x] 127 testes, 94% cobertura, CI/CD completo

### 4.2 SaaS Core (Meses 1–3)
| Feature | Descrição | Esforço |
|---|---|---|
| **API `/validation`** | Recebe JSON schema 2.0, armazena, devolve ID | 2 sem |
| **Dashboard** | Lista, filtros, drill-down por host, export CSV/JSON | 3 sem |
| **Multi-tenant + RBAC** | Organizações, projetos, roles (admin, viewer, operator) | 3 sem |
| **Webhooks** | `validation.completed`, `validation.failed` | 1 sem |
| **Retenção configurável** | 30/90/365 dias, purge automático | 1 sem |
| **Assinatura cosign** | Binário + ISO assinados, verificação no bootstrap | 2 sem |

### 4.3 Diferenciais Pós-MVP (Meses 4–12)
| Trimestre | Entregas |
|---|---|
| **Q2** | PXE boot automatizado (mesmo autorun), agent opcional para inventário contínuo, integração Ansible (callback plugin), ARM64 build |
| **Q3** | Windows/macOS host mode (via código, não binário), assinatura minisign alternativa, plugin Backstage, marketplace Terraform Registry |
| **Q4** | ML-based anomaly detection (RAM reportada vs. esperada por modelo), benchmark comparativo anônimo entre clientes, API GraphQL |

### 4.4 Dívida Técnica Conhecida (do FIELD_REPORT.md)
- [ ] Build ARM64 / Windows / macOS binários
- [ ] Assinatura digital (cosign/minisign) — roadmap Q1
- [ ] PXE automatizado com mesmo autorun
- [ ] Testes em lote real (20+ máquinas físicas)
- [ ] Dashboard de custo de retrabalho evitado por cliente

---

## 5. Go-to-Market

### 5.1 Canais
| Canal | Estratégia | Meta Ano 1 |
|---|---|---|
| **Inbound (SEO/Conteúdo)** | Blog técnico: "Como eliminar retrabalho em implantação Linux", "Terraform para bare-metal", "ISO bootável com SystemRescue" | 60% leads |
| **Parceiros (VARs/Integradores)** | Programa de parceiros: margin 20% sobre SaaS, co-marketing, enablement técnico | 30% leads |
| **Outbound direto** | ICP list (LinkedIn, ABES, eventos), cold email + demo 15 min | 10% leads |
| **Open Source** | GitHub stars, issues, contributors → pipeline orgânico | Contínuo |

### 5.2 Funil de Vendas (SaaS B2B)
```
Visitante site → Lead (demo agendada) → Trial 14 dias (chave API) → Pilot 20 máquinas → Contrato
     100%            15%                    40%                      60%              25%
```
- **Ciclo médio:** 45 dias (Starter) / 75 dias (Pro/Enterprise)
- **Demo:** validação ao vivo no laptop do prospect (binário) + Terraform apply em container

### 5.3 Marketing de Produto
- **Positioning:** *"O único gate de hardware antes da instalação — open source, auditável, zero vendor lock-in"*
- **Prova social:** FIELD_REPORT.md público, benchmarks reproduzíveis, 127 testes no CI
- **Case piloto:** 20 máquinas, taxa de reprovação real, tempo economizado, retrabalho evitado

### 5.4 Parcerias Estratégicas
| Parceiro | Valor |
|---|---|
| **SystemRescue / Debian** | Co-marketing no remaster ISO |
| **HashiCorp** | Terraform Registry verified module |
| **Integradores Linux (Red Hat, SUSE, Canonical partners)** | Bundle em ofertas de migração/implantção |
| **Distribuidores hardware (Dell, Lenovo, HP Brazil)** | Validador pré-carregado em imagens de fábrica |

---

## 6. Operações e Entrega

### 6.1 Arquitetura SaaS (AWS / GCP / Azure — multi-cloud via Terraform)
```
┌─────────────┐     ┌──────────────┐     ┌─────────────┐
│  Client     │────▶│  API Gateway │────▶│  Workers    │
│  (binário,  │     │  (Kong/      │     │  (FastAPI   │
│   Terraform)│     │   Traefik)   │     │   + Celery) │
└─────────────┘     └──────────────┘     └──────┬──────┘
                                                 │
                    ┌──────────────┐             │
                    │  PostgreSQL  │◀────────────┘
                    │  (dados +    │
                    │   audit log) │
                    └──────────────┘
```
- **Infra como código:** todo provisionamento via Terraform (dogfooding)
- **Observabilidade:** OpenTelemetry → Grafana Cloud (logs, métricas, traces)
- **CI/CD:** GitHub Actions → build → cosign sign → release → deploy staging → promote prod

### 6.2 Segurança e Compliance
- **Dados:** criptografia em trânsito (TLS 1.3) e em repouso (AES-256)
- **Autenticação:** OIDC (Auth0/Keycloak), API keys com escopo, rotação automática
- **Auditoria:** log imutável de todas as validações (WORM S3 + PostgreSQL)
- **LGPD/Privacidade:** DPA padrão, dados de hardware não são PII, retenção configurável
- **Certificações alvo:** ISO 27001 (Ano 2), SOC 2 Type II (Ano 3)

### 6.3 Suporte e SLA
| Tier | SLA Disponibilidade | Tempo Resposta (P1) | Canal |
|---|---|---|---|
| Starter | 99,5% | 8h úteis | Email + Portal |
| Professional | 99,5% | 4h úteis | Email + Slack + Portal |
| Enterprise | 99,9% | 1h (24×7) | Phone + Slack + Portal + TAM |

---

## 7. Equipe e Organização

### 7.1 Fundador / CEO (Mês 1–12)
- Produto, vendas enterprise, fundraising, parcerias

### 7.2 Contratações Ano 1
| Trimestre | Cargo | Qtde | Custo Anual (CLT + benefícios) |
|---|---|---|---|
| Q1 | Engenheiro Fullstack (Python/React/TS) | 1 | R$ 180k |
| Q1 | DevOps / SRE (Terraform, K8s, Observability) | 1 | R$ 200k |
| Q2 | Customer Success / Suporte Técnico | 1 | R$ 120k |
| Q2 | Account Executive (B2B SaaS) | 1 | R$ 180k (fixo + comissão) |
| Q3 | Engenheiro Backend (API, performance) | 1 | R$ 180k |
| Q3 | Product Designer (Dashboard, UX) | 0,5 (freelance) | R$ 60k |
| **Total Ano 1** | | **5,5** | **R$ 920k** |

### 7.3 Advisors (equity 0,5–1% cada)
- Ex-CTO de integrador grande (canal, enterprise sales)
- Maintainer SystemRescue / Debian (ISO, boot, kernel)
- Advogado LGPD/contratos SaaS

---

## 8. Financeiro

### 8.1 Necessidade de Capital (Seed)
| Item | Valor (R$) |
|---|---|
| Equipe (12 meses) | 920.000 |
| Infraestrutura (cloud, observabilidade, domínios) | 120.000 |
| Jurídico / Contábil / LGPD | 80.000 |
| Marketing (conteúdo, eventos, ads) | 150.000 |
| Reserva (15%) | 190.000 |
| **Total Seed** | **1.460.000** |

### 8.2 Projeção de Caixa (R$ mil)

| | Q1 | Q2 | Q3 | Q4 | Ano 1 |
|---|---|---|---|---|---|
| **Receita Recorrente (MRR final)** | 15 | 45 | 95 | 160 | — |
| **Receita Implantações** | 30 | 30 | 30 | 30 | 120 |
| **Total Receita** | 45 | 105 | 185 | 250 | **585** |
| **Pessoal** | 180 | 230 | 230 | 280 | 920 |
| **Infra + Tools** | 25 | 30 | 35 | 40 | 130 |
| **Marketing + Vendas** | 40 | 40 | 35 | 35 | 150 |
| **G&A (jurídico, contábil, escritório)** | 20 | 20 | 20 | 20 | 80 |
| **Total Despesas** | 265 | 320 | 320 | 375 | 1.280 |
| **Resultado Operacional** | -220 | -215 | -135 | -125 | **-695** |
| **Caixa Inicial (Seed)** | 1.460 | 1.240 | 1.025 | 890 | — |
| **Caixa Final** | 1.240 | 1.025 | 890 | 765 | 765 |

*Break-even operacional projetado no **Mês 16** (Ano 2, Q1) com MRR ~R$ 220k.*

### 8.3 KPIs Financeiros
| KPI | Meta Ano 1 | Meta Ano 2 | Meta Ano 3 |
|---|---|---|---|
| ARR | R$ 1,9M | R$ 5,4M | R$ 12M |
| NRR (Net Revenue Retention) | > 100% | > 115% | > 120% |
| CAC Payback | < 8 meses | < 6 meses | < 5 meses |
| Gross Margin | > 80% | > 85% | > 87% |
| Burn Multiple | < 2,0x | < 1,5x | < 1,0x |

---

## 9. Riscos e Mitigação

| Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|
| **Concorrente grande lança similar (Red Hat, Canonical, HashiCorp)** | Média | Alto | Open core MIT cria barreira; foco em UX + integrações + speed; patente não aplicável, mas brand + community |
| **Adoção lenta (mercado conservador, "scripts funcionam")** | Alta | Médio | Piloto gratuito 20 máquinas; case study público; ROI calculadora no site; parceiros VARs |
| **Dependência SystemRescue (projeto terceirizado)** | Baixa | Alto | Fork próprio se necessário; versão fixada + hash; roadmap de build próprio (Alpine-based) Ano 2 |
| **Segurança: binário malicioso na supply chain** | Baixa | Crítico | Cosign/minisign assinatura; SBOM; reproducible builds; `pip-audit` + `bandit` no CI |
| **Churn alto (SaaS commoditizado)** | Média | Médio | Lock-in via dados históricos + integrações (Terraform, Ansible, API); Professional Services |
| **Falta de talento técnico (Python/Rust/Go + Linux low-level)** | Média | Médio | Remoto first; equity; open source visibility; parceria com universidades |

---

## 10. Próximos Passos (90 Dias)

| Semana | Entregável | Responsável |
|---|---|---|
| 1–2 | **Landing page** + demo agendável + calculadora ROI | Founder + Designer (freelance) |
| 2–4 | **API `/validation`** (FastAPI + Postgres) + auth (API keys) | Eng Backend #1 |
| 3–5 | **Dashboard MVP** (listagem, filtros, export) | Eng Fullstack #1 |
| 4–6 | **Cosign signing** no CI/CD + verificação no bootstrap | DevOps #1 |
| 5–8 | **Programa piloto** — 5 prospects, 20 máquinas cada, NDA + case study | Founder + AE |
| 6–10 | **Multi-tenant + RBAC** + webhooks | Eng Backend #1 + Fullstack #1 |
| 8–12 | **Documentação SaaS** (OpenAPI, guides, runbooks) + **Stripe Billing** | Eng Fullstack #1 |
| 10–12 | **Launch privado** (beta fechado 10 clientes) + métricas de ativação | Todos |
| 12 | **Pitch Series A** (se tração > R$ 100k ARR + 3 enterprise pilots) | Founder |

---

## 11. Apêndices

### A. Métricas Técnicas Reais (do FIELD_REPORT.md)
```
Validação local (binário):     2,2 s CPU  | 18 MB RSS
Validação remota (SSH 8 MB):   9,7 s/host | 18 MB RSS
Simulação 1.000 PCs:           386 ms (motor) / 1,12 s wall / 18,5 MB RSS
Taxa aprovação (perfis mercado): 78,8%
Cobertura testes:              94,18% branches
Binário:                       8.017.928 bytes (ELF 64-bit, glibc 2.38)
ISO SystemRescue 13.03:        1,44 GB    | SHA256: ab65fc2769923d38a7369a24908412ffb26e4a85cafc66ea3539341cad699832
```

### B. Estrutura de Preços Detalhada
| Componente | Starter | Professional | Enterprise |
|---|---|---|---|
| Validações/mês incluídas | 1.000 | 10.000 | Ilimitado |
| Excedente (R$/1000) | 50 | 30 | — |
| Retenção dados | 90 dias | 1 ano | 3 anos |
| Usuários | 5 | 25 | Ilimitado |
| Organizações | 1 | 5 | Ilimitado |
| SSO/SAML | Não | Não | Sim |
| Assinatura binário/ISO | Não | Não | Sim |
| Suporte | Email 8h | Slack 4h | Phone 24×7 |
| SLA | 99,5% | 99,5% | 99,9% |

### C. Calculadora de ROI (para cliente)
```
Entradas:
  Máquinas/ano:          200
  Taxa reprovação real:  12% (24 máquinas)
  Retrabalho/máquina:    1,5 h
  Custo hora técnico:    R$ 120
  Custo SaaS Pro/ano:    R$ 24.000

Economia/ano = 24 × 1,5 × 120 = R$ 43.200
ROI = (43.200 - 24.000) / 24.000 = 80% no primeiro ano
Payback = 6,7 meses
```

### D. Term Sheet Seed (Referência)
- **Valor:** R$ 1,5M
- **Equity:** 12–15% (post-money R$ 10–12,5M)
- **Instrumento:** SAFE (discount 20%, valuation cap R$ 12M) ou Equity
- **Uso dos recursos:** 63% equipe, 8% infra, 5% jurídico, 10% marketing, 13% reserva
- **Milestones para Series A:** R$ 100k ARR + 3 enterprise + NRR > 100%

---

## 12. Conclusão

O **Validate-Preinstall SaaS** resolve um problema real, mensurável e recorrente em qualquer organização que instala Linux em escala. O core técnico **já existe, é testado, auditável e open source** — o que reduz drasticamente o risco de execução e acelera o time-to-market.

O modelo **Open Core + SaaS** alinha incentivos: a comunidade melhora o engine; a empresa monetiza a operação (inventário, dashboard, API, SLA, compliance). Com CAC payback < 8 meses, margem > 80% e mercado endereçável de R$ 2,3 bi (SAM Brasil/LatAm), o negócio tem fundamentos para escalar para **R$ 10M+ ARR em 3 anos** com equipe enxuta.

**Próxima decisão:** aprovar orçamento Seed (R$ 1,5M) e iniciar contratações Q1 para lançar beta fechado em 90 dias.

---

*Documento vivo — revisar mensalmente com métricas reais de piloto e pipeline.*  
*Versão 1.0 — 2026-11-29 — Reginaldo Marcilio*