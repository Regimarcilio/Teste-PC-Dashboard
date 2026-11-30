import fs from "node:fs";
import os from "node:os";
import { BaremetalChecker, HostChecker } from "./checks.js";
import { detectHardware, HardwareSpec } from "./hardware.js";
import { Mode, ValidationReport, VERSION } from "./models.js";
import { evaluate, Requirements } from "./rules.js";

export function resolveMode(requested = "auto"): Mode {
  if (requested === "host" || requested === "baremetal") {
    return requested;
  }
  const platform = os.type();
  if (platform === "Windows_NT" || platform === "Darwin") {
    return "host";
  }
  if (fs.existsSync("/etc/os-release")) {
    return "host";
  }
  return "baremetal";
}

export function runValidation(options: {
  mode?: string;
  requirements?: Requirements;
  path?: string;
  diskDevice?: string | null;
  skipOptional?: boolean;
  hardware?: HardwareSpec | null;
} = {}): ValidationReport {
  const req = options.requirements ?? new Requirements();
  const resolved = resolveMode(options.mode ?? "auto");
  const spec = options.hardware ?? detectHardware({ diskDevice: options.diskDevice });

  const checks =
    resolved === "baremetal"
      ? new BaremetalChecker(req, spec).collect()
      : new HostChecker(req, {
          path: options.path ?? "/",
          skipOptional: options.skipOptional ?? false,
          hardware: spec,
        }).collect();

  return evaluate(checks, {
    requirements: req,
    mode: resolved,
    version: VERSION,
    metadata: {
      hardware: spec,
      detection_errors: spec.errors,
    },
  });
}
