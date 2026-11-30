import os from "node:os";
import { CheckResult, Mode, SCHEMA_VERSION, Status, ValidationReport } from "./models.js";

export const CRITICAL_WEIGHT = 5;
export const WARNING_WEIGHT = 2;
export const INFO_WEIGHT = 0;

export interface RequirementsInput {
  min_ram_gb?: number;
  min_disk_gb?: number;
  min_cpu_cores?: number;
  min_node?: [number, number];
}

export class Requirements {
  readonly min_ram_gb: number;
  readonly min_disk_gb: number;
  readonly min_cpu_cores: number;
  readonly min_node: [number, number];

  constructor(input: RequirementsInput = {}) {
    this.min_ram_gb = input.min_ram_gb ?? 8.0;
    this.min_disk_gb = input.min_disk_gb ?? 20.0;
    this.min_cpu_cores = input.min_cpu_cores ?? 2;
    this.min_node = input.min_node ?? [18, 0];
  }

  toDict(): Record<string, unknown> {
    return {
      min_ram_gb: this.min_ram_gb,
      min_disk_gb: this.min_disk_gb,
      min_cpu_cores: this.min_cpu_cores,
      min_runtime: `${this.min_node[0]}.${this.min_node[1]}`,
    };
  }
}

class ScoreAccumulator {
  passedWeight = 0;
  totalWeight = 0;
  criticalFailures: string[] = [];
  warningFailures: string[] = [];

  add(check: CheckResult): void {
    if (check.advisory || check.severity === "info") {
      return;
    }
    const weight = check.severity === "critical" ? CRITICAL_WEIGHT : WARNING_WEIGHT;
    this.totalWeight += weight;
    if (check.passed) {
      this.passedWeight += weight;
    } else if (check.severity === "critical") {
      this.criticalFailures.push(check.key);
    } else {
      this.warningFailures.push(check.key);
    }
  }

  get value(): number {
    if (this.totalWeight === 0) return 100.0;
    return Math.round((100.0 * this.passedWeight) / this.totalWeight * 10) / 10;
  }
}

const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

export function evaluate(
  checks: Record<string, CheckResult>,
  options: {
    requirements: Requirements;
    mode: Mode;
    version: string;
    metadata?: Record<string, unknown>;
  },
): ValidationReport {
  const score = new ScoreAccumulator();
  const recommendations: string[] = [];

  const ordered = Object.values(checks).sort((a, b) => {
    const sevDiff = (SEVERITY_ORDER[a.severity] ?? 3) - (SEVERITY_ORDER[b.severity] ?? 3);
    if (sevDiff !== 0) return sevDiff;
    return a.name.localeCompare(b.name);
  });

  const orderedMap: Record<string, CheckResult> = {};
  for (const check of ordered) {
    orderedMap[check.key] = check;
    score.add(check);
    if (!check.passed && check.recommendation) {
      recommendations.push(check.recommendation);
    }
  }

  let status: Status;
  if (score.criticalFailures.length > 0) {
    status = "error";
  } else if (score.warningFailures.length > 0) {
    status = "warning";
  } else {
    status = "success";
  }

  const reportMetadata: Record<string, unknown> = {
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()} (${os.arch()})`,
    node_version: process.version.replace(/^v/, ""),
    requirements: options.requirements.toDict(),
    ...(options.metadata ?? {}),
  };

  return new ValidationReport({
    schema_version: SCHEMA_VERSION,
    version: options.version,
    mode: options.mode,
    status,
    valid: status !== "error",
    score: score.value,
    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00"),
    checks: orderedMap,
    recommendations,
    metadata: reportMetadata,
  });
}
