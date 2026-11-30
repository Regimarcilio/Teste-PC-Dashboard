import express, { Request, Response } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runValidation } from "./src/validator/engine.js";
import { HardwareSpec } from "./src/validator/hardware.js";
import { VERSION } from "./src/validator/models.js";
import { formatHuman, formatTerraformExternal } from "./src/validator/report.js";
import { Requirements } from "./src/validator/rules.js";
import { runSimulation } from "./src/validator/simulation.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, "public");

interface StoredReport {
  id: string;
  received_at: string;
  source: "local" | "api-ingest";
  report: Record<string, unknown>;
}

// In-memory store (ephemeral container runtime)
const reportsStore = new Map<string, StoredReport>();
let reportCounter = 0;

function saveReport(source: "local" | "api-ingest", report: Record<string, unknown>): StoredReport {
  reportCounter += 1;
  const id = `rep-${String(reportCounter).padStart(4, "0")}`;
  const entry: StoredReport = {
    id,
    received_at: new Date().toISOString(),
    source,
    report,
  };
  reportsStore.set(id, entry);
  // Keep latest 100 entries in memory
  if (reportsStore.size > 100) {
    const oldestKey = reportsStore.keys().next().value;
    if (oldestKey) reportsStore.delete(oldestKey);
  }
  return entry;
}

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static(PUBLIC_DIR));

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    version: VERSION,
    runtime: `node ${process.version}`,
  });
});

app.post("/api/validate", (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const mode = typeof body.mode === "string" ? body.mode : "host";
    const minRamGb = Number(body.min_ram_gb ?? 8);
    const minDiskGb = Number(body.min_disk_gb ?? 20);
    const minCpuCores = Number(body.min_cpu_cores ?? 2);
    const skipOptional = Boolean(body.skip_optional ?? false);
    const diskDevice = typeof body.disk_device === "string" && body.disk_device.trim()
      ? body.disk_device.trim()
      : null;
    const targetPath = typeof body.path === "string" && body.path.trim()
      ? body.path.trim()
      : "/";
    const verbose = Boolean(body.verbose ?? false);

    if (
      !Number.isFinite(minRamGb) ||
      minRamGb < 0 ||
      !Number.isFinite(minDiskGb) ||
      minDiskGb < 0 ||
      !Number.isFinite(minCpuCores) ||
      minCpuCores < 0
    ) {
      res.status(400).json({ error: "Parâmetros de requisitos inválidos." });
      return;
    }

    let hardwareOverride: HardwareSpec | null = null;
    if (body.hardware && typeof body.hardware === "object") {
      const hw = body.hardware as Record<string, unknown>;
      const diskGb = Number(hw.disk_gb ?? 0);
      const diskType = typeof hw.disk_type === "string" ? hw.disk_type : "SSD";
      const cpuCores = Number(hw.cpu_cores ?? 0);
      hardwareOverride = {
        ram_gb: Number(hw.ram_gb ?? 0),
        ram_source: "custom_input",
        cpu_cores: cpuCores,
        cpu_logical: Number(hw.cpu_logical ?? cpuCores * 2),
        cpu_model: typeof hw.cpu_model === "string" ? hw.cpu_model : "Custom Hardware",
        disk_gb: diskGb,
        disk_type: diskType,
        disks:
          diskGb > 0
            ? [
                {
                  device: "custom0",
                  size_gb: diskGb,
                  rotational: diskType === "HDD",
                  model: `Custom ${diskType}`,
                },
              ]
            : [],
        architecture: typeof hw.architecture === "string" ? hw.architecture : "x86_64",
        bios_vendor: "Custom",
        bios_version: "1.0",
        uefi: Boolean(hw.uefi ?? true),
        errors: [],
      };
    }

    const requirements = new Requirements({
      min_ram_gb: minRamGb,
      min_disk_gb: minDiskGb,
      min_cpu_cores: Math.floor(minCpuCores),
    });

    const report = runValidation({
      mode,
      requirements,
      path: targetPath,
      diskDevice,
      skipOptional,
      hardware: hardwareOverride,
    });

    const jsonReport = report.toDict();
    const stored = saveReport("local", jsonReport as unknown as Record<string, unknown>);

    res.json({
      id: stored.id,
      exit_code: report.exit_code,
      human: formatHuman(report, verbose),
      json: jsonReport,
      terraform_external: formatTerraformExternal(report),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

app.post("/api/simulate", (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const pcs = Math.min(Math.max(Math.floor(Number(body.pcs ?? 20)), 1), 5000);
    const seed = Math.floor(Number(body.seed ?? 42));
    const minRamGb = Number(body.min_ram_gb ?? 8);
    const minDiskGb = Number(body.min_disk_gb ?? 20);
    const minCpuCores = Math.floor(Number(body.min_cpu_cores ?? 2));

    const requirements = new Requirements({
      min_ram_gb: Number.isFinite(minRamGb) && minRamGb >= 0 ? minRamGb : 8,
      min_disk_gb: Number.isFinite(minDiskGb) && minDiskGb >= 0 ? minDiskGb : 20,
      min_cpu_cores: Number.isFinite(minCpuCores) && minCpuCores >= 0 ? minCpuCores : 2,
    });

    const summary = runSimulation(pcs, Number.isFinite(seed) ? seed : 42, requirements);
    res.json(summary);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

// Endpoint used by scripts/bootstrap_install.sh and ISO autorun (--api-url)
app.post("/validation", (req: Request, res: Response) => {
  const payload = req.body;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    res.status(400).json({ error: "JSON report object required" });
    return;
  }
  const stored = saveReport("api-ingest", payload as Record<string, unknown>);
  res.status(201).json({ ok: true, id: stored.id, received_at: stored.received_at });
});

app.get("/api/reports", (_req: Request, res: Response) => {
  const items = Array.from(reportsStore.values()).reverse();
  res.json({ total: items.length, items });
});

app.get("*", (_req: Request, res: Response) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

const port = Number.parseInt(process.env.PORT ?? "3000", 10) || 3000;
const host = process.env.HOST ?? "0.0.0.0";

app.listen(port, host, () => {
  console.log(`Pre-Install Validator v${VERSION} listening on http://${host}:${port}`);
});
