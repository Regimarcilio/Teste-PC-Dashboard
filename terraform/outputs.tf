output "validation" {
  description = "Resultado detalhado por PC (todas as chaves são strings)."
  value       = local.validation_results
}

output "valid_count" {
  description = "Quantidade de PCs aprovados."
  value       = local.valid_count
}

output "failed_hosts" {
  description = "PCs reprovados ou inacessíveis."
  value       = local.failed_hosts
}

output "install_approved" {
  description = "Se a política configurada aprova a instalação."
  value       = local.install_approved
}
