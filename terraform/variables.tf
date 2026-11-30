variable "pc_ips" {
  description = "IPs ou hostnames dos PCs a validar (obrigatório)."
  type        = list(string)
  nullable    = false

  validation {
    condition     = length(var.pc_ips) > 0
    error_message = "Informe pelo menos um IP/hostname em pc_ips."
  }
}

variable "ssh_user" {
  description = "Usuário SSH usado no acesso aos PCs (não use root)."
  type        = string
  default     = "validator"
}

variable "ssh_private_key_path" {
  description = "Caminho da chave SSH privada dedicada à validação."
  type        = string
  sensitive   = true
}

variable "ssh_strict_host_key_checking" {
  description = "StrictHostKeyChecking do OpenSSH (yes, no ou accept-new)."
  type        = string
  default     = "accept-new"

  validation {
    condition     = contains(["yes", "no", "accept-new"], var.ssh_strict_host_key_checking)
    error_message = "Use yes, no ou accept-new."
  }
}

variable "ssh_port" {
  description = "Porta SSH dos PCs."
  type        = number
  default     = 22

  validation {
    condition     = var.ssh_port > 0 && var.ssh_port <= 65535
    error_message = "A porta SSH deve estar entre 1 e 65535."
  }
}

variable "validator_path" {
  description = "Caminho do executável local, relativo ao módulo terraform/."
  type        = string
  default     = "../dist/validate-preinstall"
}

variable "min_ram_gb" {
  description = "RAM mínima em GB."
  type        = number
  default     = 8
}

variable "min_disk_gb" {
  description = "Disco mínimo em GB."
  type        = number
  default     = 20
}

variable "min_cpu_cores" {
  description = "Núcleos físicos mínimos."
  type        = number
  default     = 2
}

variable "require_all_valid" {
  description = "Se true, a instalação só é aprovada quando todos os PCs passam."
  type        = bool
  default     = false
}
