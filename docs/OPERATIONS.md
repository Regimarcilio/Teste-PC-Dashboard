# Runbook de Operação

## 1. Antes de começar

- Confirme que você tem o binário **e** o `.sha256` do release.
- Separe uma chave SSH dedicada (`ssh-keygen -t ed25519 -f ~/.ssh/validator_ed25519`).
- Em laboratório, isole a rede; em produção, use HTTPS e host key verificada.

## 2. Validar uma máquina com SO (modo host)

```bash
./validate-preinstall --format human
echo $?          # 0, 1 ou 2
```

Para inventário:

```bash
./validate-preinstall --json --save /var/log/validate-preinstall.json --quiet
jq '.valid, .status, .checks.ram.value' /var/log/validate-preinstall.json
```

Para CI/CD, use `--format json` e trate `1` como falha de job. O `2` é apto com
avisos; decida na pipeline se ele bloqueia ou apenas sinaliza.

## 3. Validar sem SO (bare-metal)

1. Gere o ISO (veja a seção 6) ou copie o binário para o ambiente de resgate.
2. Execute:

```bash
./validate-preinstall --mode baremetal --format human --save /tmp/report.json
```

3. Se houver mais de um disco e você quiser medir apenas o disco alvo:

```bash
./validate-preinstall --mode baremetal --disk-device /dev/nvme0n1
```

> Em bare-metal, o check de disco usa o **tamanho total** dos discos físicos
> detectados. Em host, usa o **espaço livre** no ponto de montagem.

## 4. Bootstrap em lote

```bash
SHA="$(curl -fsSL https://exemplo.com/validate-preinstall.sha256 | awk '{print $1}')"
sudo bash scripts/bootstrap_install.sh \
  --url https://exemplo.com/validate-preinstall \
  --sha256 "$SHA" \
  --api-url https://inventario.exemplo.com \
  --strict-upload
```

- `--strict-upload` faz o script falhar se o relatório não for enviado.
- `--no-upload` desabilita o envio.
- `--dry-run` valida download e checksum sem executar.
- O script propaga o exit code do validador; `7` (ou outro) indica erro
  inesperado e deve ser investigado.

### API de destino

O envio é um `POST <api>/validation` com `Content-Type: application/json` e o
corpo do relatório. A API deve responder `2xx`. O script não envia credenciais;
coloque a autenticação em um proxy reverso ou use mTLS na rede.

## 5. Terraform

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
$EDITOR terraform.tfvars

terraform init
terraform plan -out plano
terraform apply plano
```

Verifique:

```bash
terraform output valid_count
terraform output failed_hosts
terraform output install_approved
terraform output -json validation | jq
```

Para exigir 100% dos hosts:

```hcl
require_all_valid = true
```

O `terraform_data.install_gate` só é criado quando a política é satisfeita.
Substitua o `local-exec` por seu provisionador (PXE, Ansible, imagem) — o gate
é o ponto de integração.

### Requisitos no host remoto

- OpenSSH server acessível na porta configurada.
- Usuário `validator` com shell e permissão de escrita em `/tmp`.
- `sha256sum`, `mktemp`, `chmod` e `awk` disponíveis.
- O binário é Linux; o host remoto precisa da mesma família de glibc ou mais
  nova.

## 6. ISO bootável

```bash
# dependências locais
sudo apt install xorriso squashfs-tools

# ou sem sudo, via Docker
bash scripts/build_iso.sh --docker
```

O script baixa o SystemRescue 13.03, confere o SHA256 oficial, baixa o
`sysrescue-customize` e confere o hash fixado, monta a receita e gera
`dist/validate-preinstall-<versão>-systemrescue-13.03-amd64.iso` + `.sha256`.

Gravação:

```bash
lsblk                     # identifique o USB correto
sudo dd if=dist/validate-preinstall-2.0.0-systemrescue-13.03-amd64.iso \
  of=/dev/sdX bs=4M status=progress oflag=sync
sync
```

No boot, o autorun executa a validação. Para automação:

```text
validator.poweroff=1 validator.min_ram=8 validator.api=https://inventario.exemplo.com
```

### Atualizar o SystemRescue

1. Baixe o novo ISO e o `.sha256` oficial.
2. Atualize `SR_VERSION` e `SR_SHA256` em `scripts/build_iso.sh` (ou passe
   `--sr-version`/`--iso-sha256`).
3. Rode `bash scripts/build_iso.sh --docker` e valide o boot em uma VM.
4. Atualize `docs/FIELD_REPORT.md` com a versão testada.

## 7. Troubleshooting

| Sintoma | Causa provável | Ação |
| --- | --- | --- |
| `RAM: 0.0 GB` e reprovação | `/proc` e `/sys` inacessíveis e `dmidecode` sem permissão | Rode como root ou monte `/proc`/`/sys`; veja `metadata.detection_errors` |
| `Disco: 0.0 GB` | `/sys/block` vazio (container/initramfs restrito) | Use `--disk-device` ou execute no host real |
| `SO não suportado` | `/etc/os-release` ausente ou distro fora da tabela | Use `--mode baremetal` ou ajuste a tabela em `checks.py` |
| `SHA256 não confere` | Download truncado ou binário errado | Baixe novamente e compare com o release |
| `não foi possível conectar via SSH` | Porta/host/chave/firewall | Teste `ssh -i chave -p porta usuario@host true` |
| `SHA256 remoto não confere` | Corrupção na cópia | Verifique rede/disco e repita |
| `terraform validate` falha | Versão antiga do Terraform | Use >= 1.5 (o `terraform_data` exige >= 1.4) |
| ISO não boota | Gravação incorreta ou UEFI/BIOS mal configurado | Regrave com `oflag=sync`; teste em VM; confira o SHA256 |
| Autorun não executa | `ar_suffixes`/YAML sobrescrito | Verifique `/sysrescue.d/500-validator.yaml` e o log do boot |

### Coleta de evidências

```bash
./validate-preinstall --json --save report.json
sha256sum report.json
dmesg | tail -50
```

Em bare-metal, o relatório do autorun fica em
`/var/log/validate-preinstall.json` e o log em
`/var/log/validate-preinstall.log`.

## 8. Rotação e retenção

- Relatórios de inventário: retenção sugerida de 90 dias.
- Logs do autorun: efêmeros (somem no reboot); envie para a API se precisar
  de histórico.
- Chaves SSH: rotacione a cada 90 dias e remova o acesso de hosts desativados.

## 9. Checklist de release

- [ ] `pytest` e cobertura >= 85%
- [ ] `ruff check` e `ruff format --check`
- [ ] `bandit` e `pip-audit`
- [ ] `shellcheck` nos scripts
- [ ] `terraform fmt -check` e `terraform validate`
- [ ] `scripts/build_release.sh` gera binário + `.sha256`
- [ ] ISO gerado e testado em VM (BIOS e UEFI)
- [ ] `CHANGELOG.md` atualizado
- [ ] Tag `vX.Y.Z` publicada com os artefatos
