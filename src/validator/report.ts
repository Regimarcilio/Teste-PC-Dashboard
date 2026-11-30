import { CheckResult, ValidationReport } from "./models.js";

function checkLine(check: CheckResult): string {
  let label: string;
  if (check.passed) label = "[OK]";
  else if (check.severity === "critical") label = "[ERRO]";
  else if (check.severity === "warning") label = "[ATENÇÃO]";
  else label = "[INFO]";

  let message = check.message;
  for (const prefix of ["[OK] ", "[ERRO] ", "[ATENÇÃO] ", "[INFO] "]) {
    if (message.startsWith(prefix)) {
      message = message.slice(prefix.length);
      break;
    }
  }
  return `  ${label} ${check.name.padEnd(20, " ")} ${message}`;
}

export function formatHuman(report: ValidationReport, verbose = false): string {
  const lines: string[] = [];
  lines.push(`Validador de Pré-Instalação v${report.version}`);
  lines.push(`Modo: ${report.mode} | Schema: ${report.schema_version}`);

  const requirements = report.metadata.requirements as Record<string, unknown> | undefined;
  if (requirements) {
    lines.push(
      `Requisitos: RAM >= ${requirements.min_ram_gb} GB, Disco >= ${requirements.min_disk_gb} GB, CPU >= ${requirements.min_cpu_cores} núcleos, Node >= ${requirements.min_runtime}`,
    );
  }
  lines.push("-".repeat(72));
  for (const check of Object.values(report.checks)) {
    lines.push(checkLine(check));
    if (verbose) {
      lines.push(`       valor: ${String(check.value)} | exigido: ${check.required}`);
    }
  }
  lines.push("-".repeat(72));

  const statusLabel =
    report.status === "success"
      ? "SUCESSO"
      : report.status === "warning"
        ? "ATENÇÃO"
        : "ERRO";
  const validLabel = report.valid ? "SIM" : "NÃO";
  lines.push(`Status: ${statusLabel} | Score: ${report.score}/100 | Válido: ${validLabel}`);

  if (report.recommendations.length > 0) {
    lines.push("");
    lines.push("Recomendações:");
    report.recommendations.forEach((rec, index) => {
      lines.push(`  ${index + 1}. ${rec}`);
    });
  }
  return lines.join("\n");
}

export function formatJson(report: ValidationReport): string {
  return JSON.stringify(report.toDict(), null, 2);
}

export function formatTerraformExternal(report: ValidationReport): Record<string, string> {
  const hardware = (report.metadata.hardware ?? {}) as Record<string, unknown>;
  const ramCheck = report.checks.ram;
  const ramDefault = ramCheck ? ramCheck.value : "";
  const ram = hardware.ram_gb ?? ramDefault;
  const cpu = hardware.cpu_cores ?? "";
  const disk = hardware.disk_gb ?? "";
  const arch = hardware.architecture ?? "";
  const uefi = hardware.uefi ?? "";
  const failed = report.failed_checks.join(",");

  return {
    schema_version: report.schema_version,
    version: report.version,
    mode: report.mode,
    valid: report.valid ? "true" : "false",
    status: report.status,
    score: String(report.score),
    timestamp: report.timestamp,
    ram_gb: String(ram),
    cpu_cores: String(cpu),
    disk_gb: String(disk),
    architecture: String(arch),
    uefi: uefi === true ? "true" : "false",
    failed_checks: failed,
    recommendations: report.recommendations.join(" | "),
    error: "",
  };
}
