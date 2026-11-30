export type Severity = "critical" | "warning" | "info";
export type Status = "success" | "warning" | "error";
export type Mode = "host" | "baremetal";

export const SCHEMA_VERSION = "2.0";
export const VERSION = "2.0.0";

export interface CheckResult {
  key: string;
  name: string;
  passed: boolean;
  value: unknown;
  required: string;
  message: string;
  severity: Severity;
  advisory: boolean;
  recommendation: string | null;
}

export interface SerializedCheckResult {
  name: string;
  passed: boolean;
  value: unknown;
  required: string;
  message: string;
  severity: Severity;
  advisory: boolean;
  recommendation?: string | null;
}

export interface ValidationReportData {
  schema_version: string;
  version: string;
  mode: Mode;
  status: Status;
  valid: boolean;
  score: number;
  timestamp: string;
  checks: Record<string, SerializedCheckResult>;
  recommendations: string[];
  metadata: Record<string, unknown>;
}

export class ValidationReport {
  readonly schema_version: string;
  readonly version: string;
  readonly mode: Mode;
  readonly status: Status;
  readonly valid: boolean;
  readonly score: number;
  readonly timestamp: string;
  readonly checks: Record<string, CheckResult>;
  readonly recommendations: string[];
  readonly metadata: Record<string, unknown>;

  constructor(params: {
    schema_version: string;
    version: string;
    mode: Mode;
    status: Status;
    valid: boolean;
    score: number;
    timestamp: string;
    checks: Record<string, CheckResult>;
    recommendations?: string[];
    metadata?: Record<string, unknown>;
  }) {
    this.schema_version = params.schema_version;
    this.version = params.version;
    this.mode = params.mode;
    this.status = params.status;
    this.valid = params.valid;
    this.score = params.score;
    this.timestamp = params.timestamp;
    this.checks = params.checks;
    this.recommendations = params.recommendations ?? [];
    this.metadata = params.metadata ?? {};
  }

  get exit_code(): number {
    if (this.status === "success") return 0;
    if (this.status === "warning") return 2;
    return 1;
  }

  get failed_checks(): string[] {
    return Object.entries(this.checks)
      .filter(
        ([, check]) =>
          !check.passed &&
          !check.advisory &&
          (check.severity === "critical" || check.severity === "warning"),
      )
      .map(([key]) => key);
  }

  get failed_checks_all(): string[] {
    return Object.entries(this.checks)
      .filter(([, check]) => !check.passed)
      .map(([key]) => key);
  }

  toDict(): ValidationReportData {
    const serializedChecks: Record<string, SerializedCheckResult> = {};
    for (const [key, check] of Object.entries(this.checks)) {
      serializedChecks[key] = {
        name: check.name,
        passed: check.passed,
        value: check.value,
        required: check.required,
        message: check.message,
        severity: check.severity,
        advisory: check.advisory,
      };
    }

    return {
      schema_version: this.schema_version,
      version: this.version,
      mode: this.mode,
      status: this.status,
      valid: this.valid,
      score: this.score,
      timestamp: this.timestamp,
      checks: serializedChecks,
      recommendations: this.recommendations,
      metadata: this.metadata,
    };
  }
}
