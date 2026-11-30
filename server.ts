import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import express, { Request, Response } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { runValidation } from "./src/validator/engine.js";
import { HardwareSpec } from "./src/validator/hardware.js";
import { VERSION } from "./src/validator/models.js";
import { formatHuman, formatTerraformExternal } from "./src/validator/report.js";
import { Requirements } from "./src/validator/rules.js";
import { runSimulation } from "./src/validator/simulation.js";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, "public");

const HOST_RE = /^[A-Za-z0-9._:-]+$/;
const USER_RE = /^[A-Za-z0-9._-]+$/;
const MOUNT_PATH_RE = /^\/[A-Za-z0-9._/-]*$/;
const SHA256_RE = /^[0-9a-fA-F]{64}$/;
const STRICT_VALUES = new Set(["yes", "no", "accept-new"]);
const AUTH_METHODS = new Set(["key_path", "private_key", "password"]);

interface HostConfig {
  id: string;
  label: string;
  host: string;
  ssh_port: number;
  ssh_user: string;
  auth_method: "key_path" | "private_key" | "password";
  ssh_private_key_path: string;
  has_private_key: boolean;
  has_password: boolean;
  strict_host_key_checking: "yes" | "no" | "accept-new";
  connect_timeout: number;
  mount_path: string;
  validator_path: string;
  validator_sha256: string;
  api_url: string;
  allow_http: boolean;
  created_at: string;
}

interface HostSecret {
  ssh_private_key?: string;
  ssh_password?: string;
}

interface StoredReport {
  id: string;
  received_at: string;
  source: "local" | "remote-ssh" | "api-ingest";
  pc_label: string;
  report: Record<string, unknown>;
}

// In-memory stores (ephemeral container runtime)
const reportsStore = new Map<string, StoredReport>();
const hostsStore = new Map<string, HostConfig>();
const hostSecrets = new Map<string, HostSecret>();
let reportCounter = 0;
let hostCounter = 0;

function extractPcLabel(report: Record<string, unknown>, explicitLabel?: string): string {
  if (explicitLabel && explicitLabel.trim()) return explicitLabel.trim();
  if (typeof report.pc_label === "string" && report.pc_label.trim()) return report.pc_label.trim();
  const metadata = report.metadata;
  if (metadata && typeof metadata === "object") {
    const meta = metadata as Record<string, unknown>;
    if (typeof meta.pc_label === "string" && meta.pc_label.trim()) return meta.pc_label.trim();
    if (typeof meta.hostname === "string" && meta.hostname.trim()) return meta.hostname.trim();
  }
  return os.hostname();
}

function saveReport(
  source: "local" | "remote-ssh" | "api-ingest",
  report: Record<string, unknown>,
  explicitPcLabel?: string,
): StoredReport {
  reportCounter += 1;
  const id = `rep-${String(reportCounter).padStart(4, "0")}`;
  const entry: StoredReport = {
    id,
    received_at: new Date().toISOString(),
    source,
    pc_label: extractPcLabel(report, explicitPcLabel),
    report,
  };
  reportsStore.set(id, entry);
  if (reportsStore.size > 100) {
    const oldestKey = reportsStore.keys().next().value;
    if (oldestKey) reportsStore.delete(oldestKey);
  }
  return entry;
}

function validateHostPayload(body: Record<string, unknown>): {
  error?: string;
  config?: Omit<HostConfig, "id" | "created_at">;
  secret?: HostSecret;
} {
  const host = String(body.host ?? "").trim();
  const label = String(body.label ?? "").trim() || host;
  const sshUser = String(body.ssh_user ?? "validator").trim();
  const sshPort = Number(body.ssh_port ?? 22);
  const authMethodRaw = String(body.auth_method ?? "key_path").trim();
  const sshKeyPath = String(body.ssh_private_key_path ?? "").trim();
  const sshPrivateKey = typeof body.ssh_private_key === "string" ? body.ssh_private_key.trim() : "";
  const sshPassword = typeof body.ssh_password === "string" ? body.ssh_password : "";
  const strictRaw = String(body.strict_host_key_checking ?? "accept-new").trim();
  const connectTimeout = Number(body.connect_timeout ?? 10);
  const mountPath = String(body.mount_path ?? "/").trim() || "/";
  const validatorPath = String(body.validator_path ?? "../dist/validate-preinstall").trim();
  const validatorSha = String(body.validator_sha256 ?? "").trim();
  const apiUrl = String(body.api_url ?? "").trim();
  const allowHttp = Boolean(body.allow_http ?? false);

  if (!host || !HOST_RE.test(host)) {
    return { error: "Host/IP inválido. Use apenas letras, números, ponto, hífen, sublinhado ou ':'." };
  }
  if (!sshUser || !USER_RE.test(sshUser)) {
    return { error: "Usuário SSH inválido." };
  }
  if (!Number.isInteger(sshPort) || sshPort < 1 || sshPort > 65535) {
    return { error: "Porta SSH deve ser um inteiro entre 1 e 65535." };
  }
  if (!AUTH_METHODS.has(authMethodRaw)) {
    return { error: "Método de autenticação inválido." };
  }
  if (authMethodRaw === "key_path" && !sshKeyPath) {
    return { error: "Informe o caminho da chave privada SSH." };
  }
  if (authMethodRaw === "private_key" && !sshPrivateKey) {
    return { error: "Informe o conteúdo da chave privada SSH." };
  }
  if (authMethodRaw === "password" && !sshPassword) {
    return { error: "Informe a senha SSH." };
  }
  if (!STRICT_VALUES.has(strictRaw)) {
    return { error: "StrictHostKeyChecking deve ser 'yes', 'no' ou 'accept-new'." };
  }
  if (!Number.isFinite(connectTimeout) || connectTimeout < 1 || connectTimeout > 120) {
    return { error: "Timeout de conexão deve estar entre 1 e 120 segundos." };
  }
  if (!MOUNT_PATH_RE.test(mountPath)) {
    return { error: "Ponto de montagem inválido. Deve iniciar com '/' e conter apenas caracteres seguros." };
  }
  if (validatorSha && !SHA256_RE.test(validatorSha)) {
    return { error: "SHA256 do validador deve ter 64 caracteres hexadecimais." };
  }
  if (apiUrl) {
    if (!apiUrl.startsWith("https://") && !(allowHttp && apiUrl.startsWith("http://"))) {
      return { error: "API URL exige https:// (marque 'Permitir HTTP' apenas em laboratório)." };
    }
  }

  return {
    config: {
      label,
      host,
      ssh_port: sshPort,
      ssh_user: sshUser,
      auth_method: authMethodRaw as "key_path" | "private_key" | "password",
      ssh_private_key_path: sshKeyPath,
      has_private_key: Boolean(sshPrivateKey),
      has_password: Boolean(sshPassword),
      strict_host_key_checking: strictRaw as "yes" | "no" | "accept-new",
      connect_timeout: Math.floor(connectTimeout),
      mount_path: mountPath,
      validator_path: validatorPath,
      validator_sha256: validatorSha.toLowerCase(),
      api_url: apiUrl,
      allow_http: allowHttp,
    },
    secret: {
      ssh_private_key: sshPrivateKey || undefined,
      ssh_password: sshPassword || undefined,
    },
  };
}

function buildProvisioningArtifacts(
  cfg: Omit<HostConfig, "id" | "created_at">,
  req: Requirements,
): {
  terraform_tfvars: string;
  remote_validate_query: Record<string, string>;
  ssh_command: string;
} {
  const keyRef =
    cfg.auth_method === "key_path"
      ? cfg.ssh_private_key_path
      : "~/.ssh/validator_ed25519";

  const tfvars = [
    `pc_ips = ["${cfg.host}"]`,
    `ssh_user = "${cfg.ssh_user}"`,
    `ssh_private_key_path = "${keyRef}"`,
    `ssh_port = ${cfg.ssh_port}`,
    `ssh_strict_host_key_checking = "${cfg.strict_host_key_checking}"`,
    `validator_path = "${cfg.validator_path}"`,
    `min_ram_gb = ${req.min_ram_gb}`,
    `min_disk_gb = ${req.min_disk_gb}`,
    `min_cpu_cores = ${req.min_cpu_cores}`,
  ].join("\n");

  const query = {
    host: cfg.host,
    user: cfg.ssh_user,
    key: keyRef,
    strict: cfg.strict_host_key_checking,
    port: String(cfg.ssh_port),
    validator: cfg.validator_path,
    min_ram: String(req.min_ram_gb),
    min_disk: String(req.min_disk_gb),
    min_cpu: String(req.min_cpu_cores),
  };

  const sshCmd = [
    "ssh",
    `-i "${keyRef}"`,
    `-p ${cfg.ssh_port}`,
    `-o BatchMode=yes`,
    `-o ConnectTimeout=${cfg.connect_timeout}`,
    `-o StrictHostKeyChecking=${cfg.strict_host_key_checking}`,
    `${cfg.ssh_user}@${cfg.host}`,
    `"validate-preinstall --mode host --path '${cfg.mount_path}' --min-ram ${req.min_ram_gb} --min-disk ${req.min_disk_gb} --min-cpu ${req.min_cpu_cores} --json"`,
  ].join(" ");

  return {
    terraform_tfvars: tfvars,
    remote_validate_query: query,
    ssh_command: sshCmd,
  };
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

app.get("/api/hosts", (_req: Request, res: Response) => {
  const items = Array.from(hostsStore.values()).reverse();
  res.json({ total: items.length, items });
});

app.post("/api/hosts", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const parsed = validateHostPayload(body);
  if (parsed.error || !parsed.config) {
    res.status(400).json({ error: parsed.error ?? "Configuração inválida." });
    return;
  }
  hostCounter += 1;
  const id = `host-${String(hostCounter).padStart(4, "0")}`;
  const entry: HostConfig = {
    id,
    ...parsed.config,
    created_at: new Date().toISOString(),
  };
  hostsStore.set(id, entry);
  if (parsed.secret) {
    hostSecrets.set(id, parsed.secret);
  }
  res.status(201).json(entry);
});

app.delete("/api/hosts/:id", (req: Request, res: Response) => {
  const id = String(req.params.id ?? "");
  if (!hostsStore.has(id)) {
    res.status(404).json({ error: "Host não encontrado." });
    return;
  }
  hostsStore.delete(id);
  hostSecrets.delete(id);
  res.json({ ok: true, id });
});

app.post("/api/validate-remote", async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const minRamGb = Number(body.min_ram_gb ?? 8);
  const minDiskGb = Number(body.min_disk_gb ?? 20);
  const minCpuCores = Number(body.min_cpu_cores ?? 2);
  const skipOptional = Boolean(body.skip_optional ?? false);
  const hostId = typeof body.host_id === "string" ? body.host_id.trim() : "";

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

  let config: Omit<HostConfig, "id" | "created_at"> | undefined;
  let secret: HostSecret = {};

  if (hostId && hostsStore.has(hostId) && !body.host) {
    const saved = hostsStore.get(hostId)!;
    config = saved;
    secret = hostSecrets.get(hostId) ?? {};
  } else {
    const mergedBody = { ...body };
    if (hostId && hostSecrets.has(hostId)) {
      const existingSecret = hostSecrets.get(hostId)!;
      if (!mergedBody.ssh_private_key && existingSecret.ssh_private_key) {
        mergedBody.ssh_private_key = existingSecret.ssh_private_key;
      }
      if (!mergedBody.ssh_password && existingSecret.ssh_password) {
        mergedBody.ssh_password = existingSecret.ssh_password;
      }
    }
    const parsed = validateHostPayload(mergedBody);
    if (parsed.error || !parsed.config) {
      res.status(400).json({ error: parsed.error ?? "Configuração do host inválida." });
      return;
    }
    config = parsed.config;
    secret = parsed.secret ?? {};
  }

  const requirements = new Requirements({
    min_ram_gb: minRamGb,
    min_disk_gb: minDiskGb,
    min_cpu_cores: Math.floor(minCpuCores),
  });

  const artifacts = buildProvisioningArtifacts(config, requirements);

  if (config.auth_method === "password") {
    const errMsg =
      "Autenticação por senha SSH não suporta execução automática não-interativa (BatchMode=yes). Use chave privada SSH para execução remota automatizada.";
    const failedReport: Record<string, unknown> = {
      schema_version: "2.0",
      version: VERSION,
      mode: "host",
      status: "error",
      valid: false,
      score: 0,
      timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00"),
      checks: {},
      recommendations: [errMsg],
      metadata: {
        pc_label: config.label,
        target_host: config.host,
        ssh_port: config.ssh_port,
        ssh_user: config.ssh_user,
        remote_error: errMsg,
      },
    };
    const stored = saveReport("remote-ssh", failedReport, config.label);
    res.status(422).json({
      id: stored.id,
      error: errMsg,
      host_config: config,
      artifacts,
    });
    return;
  }

  let tempDir: string | null = null;
  try {
    let keyFilePath = config.ssh_private_key_path;
    if (config.auth_method === "private_key" && secret.ssh_private_key) {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "validator-ssh-"));
      keyFilePath = path.join(tempDir, "id_key");
      fs.writeFileSync(keyFilePath, secret.ssh_private_key + "\n", { mode: 0o600 });
    }

    const remoteArgs = [
      "-i",
      keyFilePath,
      "-p",
      String(config.ssh_port),
      "-o",
      "BatchMode=yes",
      "-o",
      `ConnectTimeout=${config.connect_timeout}`,
      "-o",
      `StrictHostKeyChecking=${config.strict_host_key_checking}`,
      `${config.ssh_user}@${config.host}`,
      `validate-preinstall --mode host --path '${config.mount_path.replace(/'/g, "")}' --min-ram ${requirements.min_ram_gb} --min-disk ${requirements.min_disk_gb} --min-cpu ${requirements.min_cpu_cores}${skipOptional ? " --skip-optional" : ""} --json`,
    ];

    const { stdout } = await execFileAsync("ssh", remoteArgs, {
      timeout: (config.connect_timeout + 10) * 1000,
      maxBuffer: 2 * 1024 * 1024,
    });

    const parsedJson = JSON.parse(stdout) as Record<string, unknown>;
    const existingMeta =
      parsedJson.metadata && typeof parsedJson.metadata === "object"
        ? (parsedJson.metadata as Record<string, unknown>)
        : {};
    parsedJson.metadata = {
      ...existingMeta,
      pc_label: config.label,
      target_host: config.host,
      ssh_port: config.ssh_port,
    };
    const stored = saveReport("remote-ssh", parsedJson, config.label);
    res.json({
      id: stored.id,
      reachable: true,
      host_config: config,
      json: parsedJson,
      artifacts,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const errMsg = `Não foi possível conectar via SSH em ${config.ssh_user}@${config.host}:${config.ssh_port}: ${message}`;
    const failedReport: Record<string, unknown> = {
      schema_version: "2.0",
      version: VERSION,
      mode: "host",
      status: "error",
      valid: false,
      score: 0,
      timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00"),
      checks: {},
      recommendations: [errMsg],
      metadata: {
        pc_label: config.label,
        target_host: config.host,
        ssh_port: config.ssh_port,
        ssh_user: config.ssh_user,
        remote_error: errMsg,
      },
    };
    const stored = saveReport("remote-ssh", failedReport, config.label);
    res.status(502).json({
      id: stored.id,
      error: errMsg,
      reachable: false,
      host_config: config,
      artifacts,
    });
  } finally {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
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

    const pcLabel = typeof body.pc_label === "string" ? body.pc_label.trim() : "";

    const report = runValidation({
      mode,
      requirements,
      path: targetPath,
      diskDevice,
      skipOptional,
      hardware: hardwareOverride,
    });

    const jsonReport = report.toDict();
    if (pcLabel) {
      jsonReport.metadata = {
        ...jsonReport.metadata,
        pc_label: pcLabel,
      };
    }
    const stored = saveReport("local", jsonReport as unknown as Record<string, unknown>, pcLabel);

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
