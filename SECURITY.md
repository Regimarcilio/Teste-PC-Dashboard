# Política de Segurança

## Versões suportadas

| Versão | Suporte |
| ------ | ------- |
| 2.x    | Sim     |
| 1.x    | Não     |

## Como reportar

Não abra issue pública para vulnerabilidades. Envie um e-mail para
`reginaldo.marcilio@gmail.com` com:

- versão afetada e sistema operacional;
- passos de reprodução;
- impacto observado (ex.: execução de código, vazamento de dados);
- sugestão de correção, se houver.

Retorno inicial em até 5 dias úteis. Divulgação coordenada após a correção.

## Modelo de ameaças

O validador é executado em máquinas que ainda não têm sistema confiável e,
frequentemente, com privilégios elevados. Os riscos considerados:

1. **Supply chain do executável**: download e execução como root.
   - Mitigação: `scripts/bootstrap_install.sh` exige `--sha256` e recusa
     `http://` por padrão. O ISO remasterizado embute o binário e o checksum,
     e o autorun confere o hash antes de executar.
2. **Execução remota via Terraform**: SSH em máquinas desconhecidas.
   - Mitigação: usuário dedicado (não root), `BatchMode=yes`,
     `StrictHostKeyChecking` configurável (padrão `accept-new`), cópia para
     diretório temporário com `mktemp`, verificação SHA256 no host remoto e
     limpeza ao final.
3. **Injeção de comandos**: entradas vindas de kernel cmdline, JSON do
   Terraform e nomes de host.
   - Mitigação: validação por expressão regular, argumentos passados como
     array (sem `eval`), nenhum `source` de conteúdo baixado.
4. **Negação de serviço local**: leitura de `/proc`, `/sys` e `dmidecode`.
   - Mitigação: timeouts curtos, tratamento de `OSError`, execução sem
     dependência de rede para o veredito.

## Escopo

Fora de escopo: vulnerabilidades no SystemRescue, no kernel, no firmware ou
em dependências de terceiros que não sejam corrigíveis neste projeto. Ainda
assim, registre o relato — encaminhamos ao upstream quando aplicável.

## Boas práticas para operadores

- Gere o binário em CI a partir de um commit assinado e publique o `.sha256`.
- Nunca use `--allow-http` fora de laboratório isolado.
- Use uma chave SSH dedicada, sem passphrase apenas quando automatizado, e
  restrinja o usuário `validator` a `command=` no `authorized_keys` quando
  possível.
- Verifique o SHA256 do ISO antes de gravar em USB.
