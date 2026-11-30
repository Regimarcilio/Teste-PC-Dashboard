# =========================================================
# Validação remota de PCs antes da instalação do SO
#
# O data source "external" executa scripts/remote_validate.sh,
# que copia o validador via SCP, confere o SHA256 no host remoto,
# executa em modo bare-metal e devolve JSON com valores string.
# =========================================================

locals {
  validator_abs = startswith(pathexpand(var.validator_path), "/") ? pathexpand(var.validator_path) : abspath("${path.module}/${var.validator_path}")
}

data "external" "pc" {
  for_each = toset(var.pc_ips)

  program = ["bash", "${path.module}/../scripts/remote_validate.sh"]

  query = {
    host      = each.value
    user      = var.ssh_user
    key       = var.ssh_private_key_path
    strict    = var.ssh_strict_host_key_checking
    port      = tostring(var.ssh_port)
    validator = local.validator_abs
    min_ram   = tostring(var.min_ram_gb)
    min_disk  = tostring(var.min_disk_gb)
    min_cpu   = tostring(var.min_cpu_cores)
  }
}

locals {
  validation_results = {
    for ip, data in data.external.pc : ip => data.result
  }

  valid_count = length([
    for ip, result in local.validation_results : ip
    if result.valid == "true"
  ])

  all_valid        = local.valid_count == length(var.pc_ips)
  majority_valid   = local.valid_count > length(var.pc_ips) / 2
  install_approved = var.require_all_valid ? local.all_valid : local.majority_valid

  failed_hosts = [
    for ip, result in local.validation_results : ip
    if result.valid != "true"
  ]
}

# Recurso de gate: só existe quando a política de aprovação é satisfeita.
# Substitua o local-exec pelo seu provisionador real de instalação do SO.
resource "terraform_data" "install_gate" {
  count = local.install_approved ? 1 : 0

  input = {
    valid_count = local.valid_count
    total_pcs   = length(var.pc_ips)
    mode        = var.require_all_valid ? "all" : "majority"
  }

  provisioner "local-exec" {
    command = "echo 'Instalação aprovada: ${local.valid_count}/${length(var.pc_ips)} PCs válidos'"
  }
}
