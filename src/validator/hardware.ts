import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface DiskInfo {
  device: string;
  size_gb: number;
  rotational: boolean | null;
  model: string;
}

export interface HardwareSpec {
  ram_gb: number;
  ram_source: string;
  cpu_cores: number;
  cpu_logical: number;
  cpu_model: string;
  disk_gb: number;
  disk_type: string;
  disks: DiskInfo[];
  architecture: string;
  bios_vendor: string;
  bios_version: string;
  uefi: boolean;
  errors: string[];
}

export interface CommandResult {
  status: number;
  stdout: string;
  stderr: string;
}

export type CommandRunner = (cmd: string[]) => CommandResult | null;

const BLOCK_DEVICE_RE = /^(?:sd[a-z]+|nvme\d+n\d+|vd[a-z]+|xvd[a-z]+|mmcblk\d+)$/;
const SIZE_RE = /(\d+(?:\.\d+)?)\s*(MB|GB|TB)/i;

function readText(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, "utf-8").trim();
  } catch {
    return null;
  }
}

export function defaultRunner(cmd: string[]): CommandResult | null {
  try {
    const [file, ...args] = cmd;
    const stdout = execFileSync(file, args, {
      encoding: "utf-8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stdout, stderr: "" };
  } catch {
    return null;
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function detectRam(
  procRoot: string,
  sysfsRoot: string,
  runner: CommandRunner,
): { ram_gb: number; ram_source: string; errors: string[] } {
  const errors: string[] = [];

  // 1. /proc/meminfo
  const meminfo = readText(path.join(procRoot, "meminfo"));
  if (meminfo) {
    for (const line of meminfo.split(/\r?\n/)) {
      if (line.startsWith("MemTotal:")) {
        const parts = line.trim().split(/\s+/);
        const kib = Number.parseInt(parts[1] ?? "", 10);
        if (!Number.isNaN(kib) && kib > 0) {
          return {
            ram_gb: round2(kib / 1024 / 1024),
            ram_source: "proc_meminfo",
            errors,
          };
        }
        break;
      }
    }
  }

  // 2. sysfs memory blocks
  const memoryDir = path.join(sysfsRoot, "devices/system/memory");
  const blockSizeText = readText(path.join(memoryDir, "block_size_bytes"));
  if (blockSizeText) {
    const blockSize = Number.parseInt(blockSizeText, 16);
    if (!Number.isNaN(blockSize) && blockSize > 0) {
      let totalBytes = 0;
      try {
        const entries = fs.readdirSync(memoryDir).filter((name) => /^memory\d+$/.test(name)).sort();
        for (const entry of entries) {
          const blockPath = path.join(memoryDir, entry);
          const online = readText(path.join(blockPath, "online"));
          if (online === "0") continue;
          const startText = readText(path.join(blockPath, "start_page"));
          const endText = readText(path.join(blockPath, "end_page"));
          if (!startText || !endText) continue;
          const start = Number.parseInt(startText, 10);
          const end = Number.parseInt(endText, 10);
          if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
            totalBytes += (end - start + 1) * blockSize;
          }
        }
      } catch {
        // ignore sysfs read errors
      }
      if (totalBytes > 0) {
        return {
          ram_gb: round2(totalBytes / 1024 ** 3),
          ram_source: "sysfs",
          errors,
        };
      }
    }
  }

  // 3. dmidecode
  const result = runner(["dmidecode", "-t", "memory"]);
  if (result && result.status === 0) {
    let totalMb = 0;
    for (const line of result.stdout.split(/\r?\n/)) {
      if (!line.includes("Size:")) continue;
      if (line.includes("No Module Installed") || line.includes("Unknown")) continue;
      const match = SIZE_RE.exec(line);
      if (!match) continue;
      const amount = Number.parseFloat(match[1]);
      const unit = match[2].toUpperCase();
      if (unit === "GB") totalMb += amount * 1024;
      else if (unit === "TB") totalMb += amount * 1024 * 1024;
      else totalMb += amount;
    }
    if (totalMb > 0) {
      return {
        ram_gb: round2(totalMb / 1024),
        ram_source: "dmidecode",
        errors,
      };
    }
  }

  // Fallback to Node os.totalmem() on non-Linux hosts if procfs was not present
  const totalMem = os.totalmem();
  if (totalMem > 0 && os.platform() !== "linux") {
    return {
      ram_gb: round2(totalMem / 1024 ** 3),
      ram_source: "os_totalmem",
      errors,
    };
  }

  errors.push("Não foi possível detectar a RAM (/proc, /sys e dmidecode falharam).");
  return { ram_gb: 0.0, ram_source: "unknown", errors };
}

function parseCpuinfo(text: string): { physical: number; logical: number; model: string } {
  let logical = 0;
  let model = "unknown";
  const corePairs = new Set<string>();
  const coresPerSocket = new Map<string, number>();

  for (const block of text.split(/\n\s*\n/)) {
    const fields: Record<string, string> = {};
    for (const line of block.split(/\r?\n/)) {
      const idx = line.indexOf(":");
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim();
      fields[key] = value;
    }
    if (!("processor" in fields)) continue;
    logical += 1;
    if (fields["model name"]) {
      model = fields["model name"];
    }
    const physicalId = fields["physical id"];
    const coreId = fields["core id"];
    if (physicalId !== undefined && coreId !== undefined) {
      corePairs.add(`${physicalId}:${coreId}`);
    }
    if (physicalId !== undefined && fields["cpu cores"] !== undefined) {
      const parsed = Number.parseInt(fields["cpu cores"], 10);
      if (!Number.isNaN(parsed)) {
        coresPerSocket.set(physicalId, Math.max(coresPerSocket.get(physicalId) ?? 0, parsed));
      }
    }
  }

  let physical: number;
  if (corePairs.size > 0) {
    physical = corePairs.size;
  } else if (coresPerSocket.size > 0) {
    physical = Array.from(coresPerSocket.values()).reduce((sum, v) => sum + v, 0);
  } else {
    physical = logical;
  }

  return { physical, logical, model };
}

function detectCpu(
  procRoot: string,
  runner: CommandRunner,
): { cpu_cores: number; cpu_logical: number; cpu_model: string; errors: string[] } {
  const errors: string[] = [];
  const cpuinfo = readText(path.join(procRoot, "cpuinfo"));
  if (cpuinfo) {
    const { physical, logical, model } = parseCpuinfo(cpuinfo);
    if (physical > 0) {
      return {
        cpu_cores: physical,
        cpu_logical: logical || physical,
        cpu_model: model,
        errors,
      };
    }
  }

  const result = runner(["lscpu", "-p=Core,Socket"]);
  if (result && result.status === 0) {
    const pairs = new Set(
      result.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#")),
    );
    if (pairs.size > 0) {
      const logical = os.cpus().length || pairs.size;
      return {
        cpu_cores: pairs.size,
        cpu_logical: logical,
        cpu_model: os.cpus()[0]?.model ?? "unknown",
        errors,
      };
    }
  }

  const cpus = os.cpus();
  if (cpus.length > 0) {
    errors.push("Detecção de núcleos físicos indisponível; usando núcleos lógicos.");
    return {
      cpu_cores: cpus.length,
      cpu_logical: cpus.length,
      cpu_model: cpus[0]?.model ?? "unknown",
      errors,
    };
  }

  errors.push("Não foi possível detectar a CPU.");
  return { cpu_cores: 0, cpu_logical: 0, cpu_model: "unknown", errors };
}

function iterDisks(sysfsRoot: string): DiskInfo[] {
  const disks: DiskInfo[] = [];
  const blockDir = path.join(sysfsRoot, "block");
  if (!fs.existsSync(blockDir)) return disks;

  let entries: string[] = [];
  try {
    entries = fs.readdirSync(blockDir).sort();
  } catch {
    return disks;
  }

  for (const name of entries) {
    if (!BLOCK_DEVICE_RE.test(name)) continue;
    const entryPath = path.join(blockDir, name);
    const sizeText = readText(path.join(entryPath, "size"));
    if (!sizeText) continue;
    const sectors = Number.parseInt(sizeText, 10);
    if (Number.isNaN(sectors) || sectors <= 0) continue;

    const rotationalText = readText(path.join(entryPath, "queue/rotational"));
    let rotational: boolean | null = null;
    if (rotationalText === "0") rotational = false;
    else if (rotationalText === "1") rotational = true;

    disks.push({
      device: name,
      size_gb: round2((sectors * 512) / 1024 ** 3),
      rotational,
      model: readText(path.join(entryPath, "device/model")) ?? "unknown",
    });
  }

  return disks;
}

function detectDisk(
  sysfsRoot: string,
  diskDevice?: string | null,
): { disk_gb: number; disk_type: string; disks: DiskInfo[]; errors: string[] } {
  const errors: string[] = [];
  let disks = iterDisks(sysfsRoot);

  if (diskDevice) {
    const wanted = path.basename(diskDevice);
    disks = disks.filter((disk) => disk.device === wanted);
    if (disks.length === 0) {
      errors.push(`Disco '${diskDevice}' não encontrado em ${path.join(sysfsRoot, "block")}.`);
    }
  }

  if (disks.length === 0) {
    if (errors.length === 0) {
      errors.push("Nenhum disco detectado em /sys/block.");
    }
    return { disk_gb: 0.0, disk_type: "unknown", disks: [], errors };
  }

  disks.sort((a, b) => b.size_gb - a.size_gb);
  const totalGb = round2(disks.reduce((sum, d) => sum + d.size_gb, 0));
  let diskType = "unknown";
  if (disks.some((d) => d.rotational === false)) diskType = "SSD";
  else if (disks.some((d) => d.rotational === true)) diskType = "HDD";

  return { disk_gb: totalGb, disk_type: diskType, disks, errors };
}

function detectUefi(sysfsRoot: string, runner: CommandRunner): boolean {
  try {
    if (fs.statSync(path.join(sysfsRoot, "firmware/efi")).isDirectory()) return true;
  } catch {
    // ignore
  }
  if (sysfsRoot === "/sys") {
    try {
      if (fs.statSync("/sys/firmware/efi").isDirectory()) return true;
    } catch {
      // ignore
    }
  }
  const result = runner(["dmidecode", "-t", "0"]);
  if (result && result.status === 0) {
    return result.stdout.toUpperCase().includes("UEFI");
  }
  return false;
}

function detectBios(runner: CommandRunner): {
  bios_vendor: string;
  bios_version: string;
  errors: string[];
} {
  const errors: string[] = [];
  const result = runner(["dmidecode", "-t", "bios"]);
  if (!result || result.status !== 0) {
    errors.push("dmidecode indisponível ou sem permissão; BIOS/UEFI não detalhados.");
    return { bios_vendor: "unknown", bios_version: "unknown", errors };
  }

  let vendor = "unknown";
  let version = "unknown";
  for (const line of result.stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("Vendor:")) {
      vendor = trimmed.slice("Vendor:".length).trim();
    } else if (trimmed.startsWith("Version:")) {
      version = trimmed.slice("Version:".length).trim();
    }
  }
  return { bios_vendor: vendor, bios_version: version, errors };
}

export function normalizeMachineArch(): string {
  const arch = os.arch();
  if (arch === "x64") return "x86_64";
  if (arch === "arm64") return "aarch64";
  return arch;
}

export function detectHardware(options: {
  procRoot?: string;
  sysfsRoot?: string;
  diskDevice?: string | null;
  runner?: CommandRunner;
} = {}): HardwareSpec {
  const procRoot = options.procRoot ?? "/proc";
  const sysfsRoot = options.sysfsRoot ?? "/sys";
  const runner = options.runner ?? defaultRunner;

  const errors: string[] = [];
  const ram = detectRam(procRoot, sysfsRoot, runner);
  errors.push(...ram.errors);

  const cpu = detectCpu(procRoot, runner);
  errors.push(...cpu.errors);

  const disk = detectDisk(sysfsRoot, options.diskDevice);
  errors.push(...disk.errors);

  const uefi = detectUefi(sysfsRoot, runner);
  const bios = detectBios(runner);
  errors.push(...bios.errors);

  return {
    ram_gb: ram.ram_gb,
    ram_source: ram.ram_source,
    cpu_cores: cpu.cpu_cores,
    cpu_logical: cpu.cpu_logical,
    cpu_model: cpu.cpu_model,
    disk_gb: disk.disk_gb,
    disk_type: disk.disk_type,
    disks: disk.disks,
    architecture: normalizeMachineArch(),
    bios_vendor: bios.bios_vendor,
    bios_version: bios.bios_version,
    uefi,
    errors,
  };
}
