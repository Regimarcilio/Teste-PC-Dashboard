import { runValidation } from "./engine.js";
import { DiskInfo, HardwareSpec } from "./hardware.js";
import { Requirements } from "./rules.js";

export interface ProfileDef {
  weight: number;
  ram_gb: number;
  cpu_cores: number;
  disk_gb: number;
  disk_type: string;
  uefi: boolean;
}

export const PROFILES: Record<string, ProfileDef> = {
  bom: {
    weight: 0.55,
    ram_gb: 16.0,
    cpu_cores: 8,
    disk_gb: 512.0,
    disk_type: "SSD",
    uefi: true,
  },
  medio: {
    weight: 0.25,
    ram_gb: 8.0,
    cpu_cores: 4,
    disk_gb: 256.0,
    disk_type: "SSD",
    uefi: true,
  },
  baixo: {
    weight: 0.15,
    ram_gb: 4.0,
    cpu_cores: 2,
    disk_gb: 128.0,
    disk_type: "HDD",
    uefi: false,
  },
  critico: {
    weight: 0.05,
    ram_gb: 2.0,
    cpu_cores: 1,
    disk_gb: 32.0,
    disk_type: "HDD",
    uefi: false,
  },
};

export interface SimulatedPCResult {
  id: string;
  profile: string;
  valid: boolean;
  status: string;
  score: number;
  failed_checks: string[];
  ram_gb: number;
  cpu_cores: number;
  disk_gb: number;
  uefi: boolean;
}

export interface SimulationSummary {
  schema_version: string;
  generated_at: string;
  seed: number;
  total: number;
  approved: number;
  rejected: number;
  approval_rate: number;
  majority_approved: boolean;
  duration_ms: number;
  pcs: SimulatedPCResult[];
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeightedProfile(rng: () => number): string {
  const entries = Object.entries(PROFILES);
  const totalWeight = entries.reduce((sum, [, p]) => sum + p.weight, 0);
  let target = rng() * totalWeight;
  for (const [name, prof] of entries) {
    target -= prof.weight;
    if (target <= 0) return name;
  }
  return entries[entries.length - 1][0];
}

export function buildSpec(profile: string, pcId: string): HardwareSpec {
  const data = PROFILES[profile] ?? PROFILES.bom;
  const disk: DiskInfo = {
    device: `sim${pcId}`,
    size_gb: data.disk_gb,
    rotational: data.disk_type === "HDD",
    model: `Simulated ${data.disk_type}`,
  };
  return {
    ram_gb: data.ram_gb,
    ram_source: "simulation",
    cpu_cores: data.cpu_cores,
    cpu_logical: data.cpu_cores * 2,
    cpu_model: `Simulated CPU (${profile})`,
    disk_gb: data.disk_gb,
    disk_type: data.disk_type,
    disks: [disk],
    architecture: "x86_64",
    bios_vendor: "Simulated",
    bios_version: "1.0",
    uefi: data.uefi,
    errors: [],
  };
}

export function runSimulation(
  count = 20,
  seed = 42,
  requirements = new Requirements(),
): SimulationSummary {
  const started = performance.now();
  const rng = createMulberry32(seed);
  const results: SimulatedPCResult[] = [];

  for (let i = 1; i <= count; i++) {
    const profile = pickWeightedProfile(rng);
    const pcId = `pc-${String(i).padStart(4, "0")}`;
    const hardware = buildSpec(profile, pcId);
    const report = runValidation({
      mode: "baremetal",
      requirements,
      hardware,
    });
    results.push({
      id: pcId,
      profile,
      valid: report.valid,
      status: report.status,
      score: report.score,
      failed_checks: report.failed_checks,
      ram_gb: hardware.ram_gb,
      cpu_cores: hardware.cpu_cores,
      disk_gb: hardware.disk_gb,
      uefi: hardware.uefi,
    });
  }

  const durationMs = Math.round((performance.now() - started) * 100) / 100;
  const approved = results.filter((r) => r.valid).length;
  const rejected = results.length - approved;

  return {
    schema_version: "2.0",
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00"),
    seed,
    total: results.length,
    approved,
    rejected,
    approval_rate: results.length > 0 ? Math.round((approved / results.length) * 1000) / 10 : 0,
    majority_approved: approved > results.length / 2,
    duration_ms: durationMs,
    pcs: results,
  };
}
