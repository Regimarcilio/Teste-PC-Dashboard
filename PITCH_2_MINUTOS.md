# Validate-Preinstall — Pitch de 2 Minutos

## O Problema (30s)
- Install SO em hardware inadequado = retrabalho, chamados, máquinas ociosas
- Modelo antigo: aprovava 7,63 GB RAM como "válido" (mínimo 8 GB)
- Custo: R$ 1.500–2.500 por máquina em retrabalho

## A Solução (30s)
- Validate-Preinstall: gate de hardware ANTES da instalação
- Validação em 2 segundos
- Gate crítico: falha → exit 1 → instalação bloqueada (independente do score)
- Score 0–100 é apenas informativo
- Três formas: CLI, Terraform, ISO SystemRescue

## Diferenciais (30s)
1. Gate crítico absoluto (não importa o score)
2. Bootstrap seguro (SHA256, HTTPS, sem source/eval)
3. ISO SystemRescue remasterizada (BIOS+UEFI, autorun)
4. Terraform module validado (HCL limpo, SSH sem root)

## Mercado (30s)
- Brasil/LatAm 2026: R$ 2,3 bi SAM
- Modelo Open Core + SaaS
- Starter R$ 499 / Professional R$ 1.999 / Enterprise R$ 5.999
- Projeção: R$ 1,9 mi ARR (Ano 1) → R$ 12 mi (Ano 3)
- Break-even: mês 16

## Pedido (20s)
- Captando Seed de R$ 1,46 mi
- Piloto gratuito 20 máquinas
- Se não economizar 10× no 1º mês, cancela

## Fechamento (10s)
- Hoje: 10–15 min/máquina
- Com a gente: 2 segundos
- Em 15 min já rodamos o piloto. Quer conversar?

## Demo Rápida (opcional - 10s)
- `./validate-preinstall --json --min-ram 8` → exit 1
- `./validate-preinstall --min-ram 4` → exit 0
- `sha256sum -c validate-preinstall.sha256` → integridade verificada