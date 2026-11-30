import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { HardwareSpec, normalizeMachineArch } from "./hardware.js";
import { CheckResult } from "./models.js";
import { Requirements } from "./rules.js";

const OS_RELEASE_PATH = "/etc/os-release";

function readOsRelease(filePath = OS_RELEASE_PATH): Record<string, string> {
  const data: Record<string, string> = {};
  try {
    const content = fs.readFileSync(filePath, "utf-8");
    for (const line of content.split(/\r?\n/)) {
      if (!line.includes("=") || line.startsWith("#")) continue;
      const idx = line.indexOf("=");
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      data[key] = val;
    }
  } catch {
    return data;
  }
  return data;
}

function commandVersion(candidates: string[]): { executable: string | null; version: string | null } {
  for (const name of candidates) {
    try {
      const whichOut = execFileSync("which", [name], {
        encoding: "utf-8",
        timeout: 1500,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      if (!whichOut) continue;
      const execPath = whichOut.split(/\r?\n/)[0];
      const out = execFileSync(execPath, ["--version"], {
        encoding: "utf-8",
        timeout: 2000,
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
      const firstLine = out.split(/\r?\n/)[0];
      return { executable: execPath, version: firstLine || "unknown" };
    } catch {
      continue;
    }
  }
  return { executable: null, version: null };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export class HostChecker {
  readonly requirements: Requirements;
  readonly targetPath: string;
  readonly skipOptional: boolean;
  readonly hardware: HardwareSpec | null;

  constructor(
    requirements: Requirements,
    options: {
      path?: string;
      skipOptional?: boolean;
      hardware?: HardwareSpec | null;
    } = {},
  ) {
    this.requirements = requirements;
    this.targetPath = options.path ?? "/";
    this.skipOptional = options.skipOptional ?? false;
    this.hardware = options.hardware ?? null;
  }

  collect(): Record<string, CheckResult> {
    const checks: Record<string, CheckResult> = {
      ram: this.checkRam(),
      disk: this.checkDisk(),
      os: this.checkOs(),
      runtime: this.checkRuntime(),
      cpu: this.checkCpu(),
      architecture: this.checkArchitecture(),
      uefi: this.checkUefi(),
    };
    if (!this.skipOptional) {
      checks.mysql = this.checkMysql();
      checks.vscode = this.checkVscode();
      checks.browser = this.checkBrowser();
    }
    return checks;
  }

  checkRam(): CheckResult {
    const minRam = this.requirements.min_ram_gb;
    let ramGb = 0.0;
    if (this.hardware && this.hardware.ram_gb > 0) {
      ramGb = this.hardware.ram_gb;
    } else {
      ramGb = round2(os.totalmem() / 1024 ** 3);
      if (ramGb <= 0) {
        try {
          const meminfo = fs.readFileSync("/proc/meminfo", "utf-8");
          for (const line of meminfo.split(/\r?\n/)) {
            if (line.startsWith("MemTotal:")) {
              const kib = Number.parseInt(line.trim().split(/\s+/)[1] ?? "", 10);
              if (!Number.isNaN(kib)) ramGb = round2(kib / 1024 ** 2);
              break;
            }
          }
        } catch {
          // ignore
        }
      }
    }

    const passed = ramGb >= minRam;
    let message: string;
    let recommendation: string | null = null;
    if (ramGb <= 0) {
      message = "[ERRO] RAM: não foi possível detectar a memória instalada.";
      recommendation =
        "Verifique se /proc/meminfo está disponível ou execute com permissão para usar dmidecode.";
    } else if (passed) {
      message = `[OK] RAM: ${ramGb} GB (mínimo: ${minRam} GB)`;
    } else {
      message = `[ERRO] RAM: ${ramGb} GB (mínimo: ${minRam} GB) - insuficiente.`;
      recommendation = `Aumentar a RAM para pelo menos ${minRam} GB (atual: ${ramGb} GB).`;
    }

    return {
      key: "ram",
      name: "RAM",
      passed,
      value: ramGb,
      required: `>= ${minRam} GB`,
      message,
      severity: "critical",
      advisory: false,
      recommendation,
    };
  }

  checkDisk(): CheckResult {
    const minDisk = this.requirements.min_disk_gb;
    let freeGb = 0;
    let totalGb = 0;
    try {
      const stats = fs.statfsSync(this.targetPath);
      const bsize = Number(stats.bsize);
      const bfree = Number(stats.bavail);
      const blocks = Number(stats.blocks);
      freeGb = round2((bfree * bsize) / 1024 ** 3);
      totalGb = round2((blocks * bsize) / 1024 ** 3);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return {
        key: "disk",
        name: "Disco",
        passed: false,
        value: "unknown",
        required: `>= ${minDisk} GB livres em ${this.targetPath}`,
        message: `[ERRO] Disco: não foi possível medir ${this.targetPath}: ${detail}`,
        severity: "critical",
        advisory: false,
        recommendation: "Verifique o ponto de montagem informado em --path.",
      };
    }

    const passed = freeGb >= minDisk;
    const message = passed
      ? `[OK] Disco: ${freeGb} GB livres de ${totalGb} GB em ${this.targetPath} (mínimo: ${minDisk} GB)`
      : `[ERRO] Disco: ${freeGb} GB livres de ${totalGb} GB em ${this.targetPath} (mínimo: ${minDisk} GB) - espaço insuficiente.`;
    const recommendation = passed
      ? null
      : `Liberar pelo menos ${minDisk} GB livres em ${this.targetPath} (atual: ${freeGb} GB).`;

    return {
      key: "disk",
      name: "Disco",
      passed,
      value: `${freeGb} GB livres de ${totalGb} GB`,
      required: `>= ${minDisk} GB livres`,
      message,
      severity: "critical",
      advisory: false,
      recommendation,
    };
  }

  checkOs(): CheckResult {
    const system = os.type();
    const release = os.release();
    const required = "Windows 10+ / macOS 11+ / Ubuntu 20.04+ / Debian 11+";

    if (system === "Linux") {
      const data = readOsRelease();
      const distro = (data.ID ?? "").toLowerCase();
      const versionId = data.VERSION_ID ?? "";
      const pretty = data.PRETTY_NAME ?? `Linux ${release}`;

      if (distro === "ubuntu") {
        const match = /^(\d+)\.(\d+)/.exec(versionId);
        if (match) {
          const major = Number.parseInt(match[1], 10);
          const minor = Number.parseInt(match[2], 10);
          if (major < 20 || (major === 20 && minor < 4)) {
            return this.osFailure(pretty, required, "Ubuntu 20.04 ou superior é obrigatório.");
          }
        }
        return this.osSuccess(pretty, required);
      }

      if (distro === "debian" || distro === "raspbian") {
        const match = /^(\d+)/.exec(versionId);
        if (match && Number.parseInt(match[1], 10) < 11) {
          return this.osFailure(pretty, required, "Debian 11 ou superior é obrigatório.");
        }
        return this.osSuccess(pretty, required);
      }

      const kernelMatch = /^(\d+)\.(\d+)/.exec(release);
      if (kernelMatch && Number.parseInt(kernelMatch[1], 10) < 5) {
        return this.osFailure(
          pretty,
          required,
          `Kernel ${release} é antigo; recomenda-se Linux 5.4+.`,
        );
      }
      return this.osSuccess(pretty, required);
    }

    if (system === "Windows_NT") {
      const major = Number.parseInt(release.split(".")[0] ?? "0", 10);
      if (major < 10) {
        return this.osFailure(
          `Windows ${release}`,
          required,
          "Windows 10 ou superior é obrigatório.",
        );
      }
      return this.osSuccess(`Windows ${release}`, required);
    }

    if (system === "Darwin") {
      return this.osSuccess(`macOS (${release})`, required);
    }

    return this.osFailure(system || "desconhecido", required, "Sistema operacional não suportado.");
  }

  private osSuccess(value: string, required: string): CheckResult {
    return {
      key: "os",
      name: "Sistema Operacional",
      passed: true,
      value,
      required,
      message: `[OK] SO: ${value}`,
      severity: "critical",
      advisory: false,
      recommendation: null,
    };
  }

  private osFailure(value: string, required: string, detail: string): CheckResult {
    return {
      key: "os",
      name: "Sistema Operacional",
      passed: false,
      value,
      required,
      message: `[ERRO] SO: ${value} - ${detail}`,
      severity: "critical",
      advisory: false,
      recommendation: "Atualizar o sistema operacional para uma versão suportada.",
    };
  }

  checkRuntime(): CheckResult {
    const versionStr = process.version.replace(/^v/, "");
    const parts = versionStr.split(".").map((n) => Number.parseInt(n, 10));
    const current: [number, number] = [parts[0] ?? 0, parts[1] ?? 0];
    const required = this.requirements.min_node;
    const passed =
      current[0] > required[0] || (current[0] === required[0] && current[1] >= required[1]);
    const currentText = `${current[0]}.${current[1]}`;
    const requiredText = `${required[0]}.${required[1]}`;

    return {
      key: "runtime",
      name: "Runtime Node.js",
      passed,
      value: currentText,
      required: `>= ${requiredText}`,
      message: passed
        ? `[OK] Node.js: ${currentText} (mínimo: ${requiredText})`
        : `[ERRO] Node.js: ${currentText} (mínimo: ${requiredText}) - desatualizado.`,
      severity: "critical",
      advisory: false,
      recommendation: passed ? null : `Atualizar o Node.js para ${requiredText}+.`,
    };
  }

  checkCpu(): CheckResult {
    const minCores = this.requirements.min_cpu_cores;
    const logical = this.hardware?.cpu_logical ?? os.cpus().length;
    const physical = this.hardware?.cpu_cores ?? logical;
    const passed = physical >= minCores;
    const value = `${physical} físicos / ${logical} lógicos`;

    return {
      key: "cpu",
      name: "CPU",
      passed,
      value,
      required: `>= ${minCores} núcleos físicos`,
      message: passed
        ? `[OK] CPU: ${value} (mínimo: ${minCores} núcleos físicos)`
        : `[ATENÇÃO] CPU: ${value} (recomendado: ${minCores}+ núcleos físicos)`,
      severity: "warning",
      advisory: false,
      recommendation: passed ? null : `Considerar CPU com ${minCores}+ núcleos físicos.`,
    };
  }

  checkArchitecture(): CheckResult {
    const arch = this.hardware?.architecture ?? normalizeMachineArch();
    const is64Bit =
      ["x86_64", "AMD64", "aarch64", "arm64"].includes(arch) || arch.toLowerCase().includes("64");

    return {
      key: "architecture",
      name: "Arquitetura",
      passed: is64Bit,
      value: arch,
      required: "64-bit",
      message: is64Bit
        ? `[OK] Arquitetura: ${arch} (64-bit)`
        : `[ATENÇÃO] Arquitetura: ${arch} (32-bit detectado; usar 64-bit)`,
      severity: "warning",
      advisory: false,
      recommendation: is64Bit ? null : "Usar uma instalação de 64 bits.",
    };
  }

  checkUefi(): CheckResult {
    let uefi = false;
    if (this.hardware !== null) {
      uefi = this.hardware.uefi;
    } else {
      try {
        uefi = fs.statSync("/sys/firmware/efi").isDirectory();
      } catch {
        uefi = false;
      }
    }

    return {
      key: "uefi",
      name: "Firmware",
      passed: uefi,
      value: uefi ? "UEFI" : "BIOS/legacy",
      required: "recomendado",
      message: uefi
        ? "[INFO] Firmware: UEFI detectado"
        : "[INFO] Firmware: BIOS/legacy detectado (UEFI é recomendado, não obrigatório)",
      severity: "info",
      advisory: true,
      recommendation: null,
    };
  }

  checkMysql(): CheckResult {
    const { executable, version } = commandVersion(["mysql", "mariadb", "mysqld"]);
    if (executable) {
      return {
        key: "mysql",
        name: "MySQL/MariaDB",
        passed: true,
        value: version,
        required: "opcional",
        message: `[OK] MySQL/MariaDB: ${version}`,
        severity: "info",
        advisory: false,
        recommendation: null,
      };
    }
    return {
      key: "mysql",
      name: "MySQL/MariaDB",
      passed: false,
      value: "não instalado",
      required: "opcional",
      message: "[INFO] MySQL/MariaDB: não detectado (opcional para desenvolvimento)",
      severity: "info",
      advisory: false,
      recommendation: null,
    };
  }

  checkVscode(): CheckResult {
    const { executable, version } = commandVersion(["code", "codium"]);
    if (executable) {
      return {
        key: "vscode",
        name: "VS Code",
        passed: true,
        value: version,
        required: "opcional",
        message: `[OK] VS Code: ${version}`,
        severity: "info",
        advisory: false,
        recommendation: null,
      };
    }
    return {
      key: "vscode",
      name: "VS Code",
      passed: false,
      value: "não instalado",
      required: "opcional",
      message: "[INFO] VS Code: não detectado (opcional para desenvolvimento)",
      severity: "info",
      advisory: false,
      recommendation: null,
    };
  }

  checkBrowser(): CheckResult {
    const { executable, version } = commandVersion([
      "google-chrome",
      "chromium",
      "chromium-browser",
      "firefox",
      "microsoft-edge",
    ]);
    if (executable) {
      return {
        key: "browser",
        name: "Navegador",
        passed: true,
        value: version,
        required: "opcional",
        message: `[OK] Navegador: ${version}`,
        severity: "info",
        advisory: false,
        recommendation: null,
      };
    }
    return {
      key: "browser",
      name: "Navegador",
      passed: false,
      value: "não instalado",
      required: "opcional",
      message: "[INFO] Navegador: não detectado (opcional)",
      severity: "info",
      advisory: false,
      recommendation: null,
    };
  }
}

export class BaremetalChecker {
  readonly requirements: Requirements;
  readonly hardware: HardwareSpec;

  constructor(requirements: Requirements, hardware: HardwareSpec) {
    this.requirements = requirements;
    this.hardware = hardware;
  }

  collect(): Record<string, CheckResult> {
    const spec = this.hardware;
    const minRam = this.requirements.min_ram_gb;
    const minDisk = this.requirements.min_disk_gb;
    const minCpu = this.requirements.min_cpu_cores;

    let ramPassed = false;
    let ramMessage: string;
    let ramRecommendation: string | null = null;
    if (spec.ram_gb <= 0) {
      ramMessage = "[ERRO] RAM: não foi possível detectar a memória instalada.";
      ramRecommendation =
        "Verificar se o kernel expõe /proc/meminfo ou executar com dmidecode disponível e permissão de root.";
    } else {
      ramPassed = spec.ram_gb >= minRam;
      if (ramPassed) {
        ramMessage = `[OK] RAM: ${spec.ram_gb} GB (mínimo: ${minRam} GB)`;
      } else {
        ramMessage = `[ERRO] RAM: ${spec.ram_gb} GB (mínimo: ${minRam} GB) - insuficiente.`;
        ramRecommendation = `Aumentar a RAM para pelo menos ${minRam} GB (atual: ${spec.ram_gb} GB).`;
      }
    }

    let diskPassed = false;
    let diskMessage: string;
    let diskRecommendation: string | null = null;
    if (spec.disk_gb <= 0) {
      diskMessage = "[ERRO] Disco: nenhum disco de armazenamento foi detectado.";
      diskRecommendation =
        "Verificar drivers de armazenamento (NVMe/AHCI/virtio) e se /sys/block lista o disco alvo.";
    } else {
      diskPassed = spec.disk_gb >= minDisk;
      if (diskPassed) {
        diskMessage = `[OK] Disco: ${spec.disk_gb} GB totais em ${spec.disks.length} dispositivo(s) (mínimo: ${minDisk} GB)`;
      } else {
        diskMessage = `[ERRO] Disco: ${spec.disk_gb} GB totais (mínimo: ${minDisk} GB) - capacidade insuficiente.`;
        diskRecommendation = `Usar disco com pelo menos ${minDisk} GB (atual: ${spec.disk_gb} GB).`;
      }
    }

    const cpuPassed = spec.cpu_cores >= minCpu;
    const cpuMessage = cpuPassed
      ? `[OK] CPU: ${spec.cpu_cores} núcleos físicos / ${spec.cpu_logical} lógicos (mínimo: ${minCpu})`
      : `[ATENÇÃO] CPU: ${spec.cpu_cores} núcleos físicos (recomendado: ${minCpu}+)`;

    const arch = spec.architecture;
    const archPassed =
      ["x86_64", "AMD64", "aarch64", "arm64"].includes(arch) || arch.toLowerCase().includes("64");

    return {
      ram: {
        key: "ram",
        name: "RAM",
        passed: ramPassed,
        value: spec.ram_gb,
        required: `>= ${minRam} GB`,
        message: ramMessage,
        severity: "critical",
        advisory: false,
        recommendation: ramRecommendation,
      },
      disk: {
        key: "disk",
        name: "Disco",
        passed: diskPassed,
        value: spec.disk_gb,
        required: `>= ${minDisk} GB`,
        message: diskMessage,
        severity: "critical",
        advisory: false,
        recommendation: diskRecommendation,
      },
      cpu: {
        key: "cpu",
        name: "CPU",
        passed: cpuPassed,
        value: `${spec.cpu_cores} físicos / ${spec.cpu_logical} lógicos`,
        required: `>= ${minCpu} núcleos físicos`,
        message: cpuMessage,
        severity: "warning",
        advisory: false,
        recommendation: cpuPassed ? null : `Considerar CPU com ${minCpu}+ núcleos físicos.`,
      },
      architecture: {
        key: "architecture",
        name: "Arquitetura",
        passed: archPassed,
        value: arch,
        required: "64-bit",
        message: archPassed
          ? `[OK] Arquitetura: ${arch} (64-bit)`
          : `[ATENÇÃO] Arquitetura: ${arch} (32-bit detectado; usar 64-bit)`,
        severity: "warning",
        advisory: false,
        recommendation: archPassed ? null : "Usar uma instalação de 64 bits.",
      },
      disk_type: {
        key: "disk_type",
        name: "Tipo de disco",
        passed: spec.disk_type === "SSD" || spec.disk_type === "HDD",
        value: spec.disk_type,
        required: "SSD ou HDD",
        message: `[INFO] Disco: ${spec.disk_type} (${
          spec.disks.map((d) => d.device).join(", ") || "nenhum"
        })`,
        severity: "info",
        advisory: true,
        recommendation: null,
      },
      uefi: {
        key: "uefi",
        name: "Firmware",
        passed: spec.uefi,
        value: spec.uefi ? "UEFI" : "BIOS/legacy",
        required: "recomendado",
        message: spec.uefi
          ? "[INFO] Firmware: UEFI detectado"
          : "[INFO] Firmware: BIOS/legacy detectado (UEFI é recomendado, não obrigatório)",
        severity: "info",
        advisory: true,
        recommendation: null,
      },
    };
  }
}
