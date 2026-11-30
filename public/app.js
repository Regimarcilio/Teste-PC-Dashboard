const tabButtons = document.querySelectorAll(".tabs .tab-btn");
const panels = document.querySelectorAll(".panel");

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.getAttribute("data-tab");
    tabButtons.forEach((b) => b.classList.remove("active"));
    panels.forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${target}`)?.classList.add("active");
    if (target === "reports") loadReports();
  });
});

const outTabs = document.querySelectorAll(".subtabs .tab-btn");
outTabs.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.getAttribute("data-out");
    outTabs.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    for (const key of ["table", "human", "json", "tf"]) {
      const el = document.getElementById(`out-${key}`);
      if (el) el.classList.toggle("hidden", key !== target);
    }
  });
});

const customHwCheckbox = document.getElementById("val-use-custom-hw");
const customHwBox = document.getElementById("custom-hw-box");
customHwCheckbox?.addEventListener("change", () => {
  customHwBox?.classList.toggle("hidden", !customHwCheckbox.checked);
});

const modeSelect = document.getElementById("val-mode");
const hostCommCard = document.getElementById("host-comm-card");
const hostTargetType = document.getElementById("host-target-type");
const remoteHostFields = document.getElementById("remote-host-fields");
const hostAuthMethod = document.getElementById("host-auth-method");

let selectedSavedHostId = null;

function syncModeVisibility() {
  const mode = modeSelect.value;
  const showHost = mode === "host" || mode === "auto";
  hostCommCard?.classList.toggle("hidden", !showHost);
}

const localHostFields = document.getElementById("local-host-fields");

function syncTargetTypeVisibility() {
  const isRemote = hostTargetType.value === "remote";
  localHostFields?.classList.toggle("hidden", isRemote);
  remoteHostFields?.classList.toggle("hidden", !isRemote);
  if (isRemote) loadSavedHosts();
}

function syncAuthFields() {
  const method = hostAuthMethod.value;
  document.getElementById("auth-key-path-wrap")?.classList.toggle("hidden", method !== "key_path");
  document.getElementById("auth-private-key-wrap")?.classList.toggle("hidden", method !== "private_key");
  document.getElementById("auth-password-wrap")?.classList.toggle("hidden", method !== "password");
}

modeSelect?.addEventListener("change", syncModeVisibility);
hostTargetType?.addEventListener("change", syncTargetTypeVisibility);
hostAuthMethod?.addEventListener("change", syncAuthFields);

function collectHostPayload() {
  return {
    label: document.getElementById("host-label").value.trim(),
    host: document.getElementById("host-ip").value.trim(),
    ssh_port: Number(document.getElementById("host-port").value),
    ssh_user: document.getElementById("host-user").value.trim(),
    auth_method: hostAuthMethod.value,
    ssh_private_key_path: document.getElementById("host-key-path").value.trim(),
    ssh_private_key: document.getElementById("host-private-key").value,
    ssh_password: document.getElementById("host-password").value,
    strict_host_key_checking: document.getElementById("host-strict").value,
    connect_timeout: Number(document.getElementById("host-timeout").value),
    mount_path: document.getElementById("val-path").value.trim() || "/",
    validator_path: document.getElementById("host-validator-path").value.trim(),
    validator_sha256: document.getElementById("host-sha256").value.trim(),
    api_url: document.getElementById("host-api-url").value.trim(),
    allow_http: document.getElementById("host-allow-http").checked,
  };
}

async function loadSavedHosts() {
  const res = await fetch("/api/hosts");
  const data = await res.json();
  const wrap = document.getElementById("saved-hosts-wrap");
  const tbody = document.getElementById("saved-hosts-tbody");
  const items = data.items || [];
  wrap?.classList.toggle("hidden", items.length === 0);
  tbody.innerHTML = "";

  for (const h of items) {
    const authLabel =
      h.auth_method === "key_path"
        ? `Chave (${h.ssh_private_key_path})`
        : h.auth_method === "private_key"
          ? "Chave inline (salva)"
          : "Senha (salva)";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(h.label)}</td>
      <td>${escapeHtml(h.host)}:${h.ssh_port}</td>
      <td>${escapeHtml(h.ssh_user)}</td>
      <td>${escapeHtml(authLabel)}</td>
      <td>${escapeHtml(h.strict_host_key_checking)}</td>
      <td>
        <button type="button" class="secondary btn-use-host" data-id="${escapeHtml(h.id)}" style="padding:4px 8px;font-size:0.78rem;">Carregar</button>
        <button type="button" class="secondary btn-del-host" data-id="${escapeHtml(h.id)}" style="padding:4px 8px;font-size:0.78rem;">Remover</button>
      </td>
    `;
    tbody.appendChild(tr);

    tr.querySelector(".btn-use-host")?.addEventListener("click", () => {
      selectedSavedHostId = h.id;
      document.getElementById("host-label").value = h.label;
      document.getElementById("host-ip").value = h.host;
      document.getElementById("host-port").value = String(h.ssh_port);
      document.getElementById("host-user").value = h.ssh_user;
      hostAuthMethod.value = h.auth_method;
      syncAuthFields();
      document.getElementById("host-key-path").value = h.ssh_private_key_path || "";
      document.getElementById("host-private-key").value = "";
      document.getElementById("host-password").value = "";
      document.getElementById("host-strict").value = h.strict_host_key_checking;
      document.getElementById("host-timeout").value = String(h.connect_timeout);
      document.getElementById("val-path").value = h.mount_path || "/";
      document.getElementById("host-validator-path").value = h.validator_path || "";
      document.getElementById("host-sha256").value = h.validator_sha256 || "";
      document.getElementById("host-api-url").value = h.api_url || "";
      document.getElementById("host-allow-http").checked = Boolean(h.allow_http);
      document.getElementById("host-save-msg").textContent = `Host '${h.label}' carregado.`;
    });

    tr.querySelector(".btn-del-host")?.addEventListener("click", async () => {
      await fetch(`/api/hosts/${encodeURIComponent(h.id)}`, { method: "DELETE" });
      if (selectedSavedHostId === h.id) selectedSavedHostId = null;
      loadSavedHosts();
    });
  }
}

document.getElementById("btn-save-host")?.addEventListener("click", async () => {
  const msgEl = document.getElementById("host-save-msg");
  const payload = collectHostPayload();
  const res = await fetch("/api/hosts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    msgEl.textContent = `Erro: ${data.error}`;
    return;
  }
  selectedSavedHostId = data.id;
  msgEl.textContent = `Host '${data.label}' salvo (${data.id}).`;
  loadSavedHosts();
});

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function statusBadge(status, valid) {
  if (status === "success") return `<span class="badge badge-ok">SUCESSO (exit 0)</span>`;
  if (status === "warning") return `<span class="badge badge-warn">ATENÇÃO (exit 2)</span>`;
  return `<span class="badge badge-err">ERRO (exit 1) · Válido: ${valid ? "SIM" : "NÃO"}</span>`;
}

function renderReportResult(report, exitCode, humanText, tfExternal) {
  document.getElementById("validate-output")?.classList.remove("hidden");
  document.getElementById("validate-verdict").innerHTML = `
    ${statusBadge(report.status, report.valid)}
    <span><strong>Modo:</strong> ${escapeHtml(report.mode)}</span>
    <span><strong>Score:</strong> ${report.score}/100</span>
    <span><strong>Válido:</strong> ${report.valid ? "SIM" : "NÃO"}</span>
    <span><strong>Exit code:</strong> ${exitCode}</span>
  `;

  const tbody = document.getElementById("checks-tbody");
  tbody.innerHTML = "";
  for (const check of Object.values(report.checks || {})) {
    const badgeClass = check.passed
      ? "badge-ok"
      : check.severity === "critical"
        ? "badge-err"
        : check.severity === "warning"
          ? "badge-warn"
          : "badge-info";
    const statusText = check.passed ? "OK" : check.severity === "info" ? "INFO" : "FALHA";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="badge ${badgeClass}">${statusText}</span></td>
      <td>${escapeHtml(check.name)}</td>
      <td>${escapeHtml(check.severity)}${check.advisory ? " (advisory)" : ""}</td>
      <td>${escapeHtml(String(check.value))}</td>
      <td>${escapeHtml(check.required)}</td>
      <td>${escapeHtml(check.message)}</td>
    `;
    tbody.appendChild(tr);
  }

  const recBox = document.getElementById("recommendations-box");
  if (report.recommendations?.length) {
    recBox.innerHTML = `<strong>Recomendações:</strong><ul>${report.recommendations
      .map((r) => `<li>${escapeHtml(r)}</li>`)
      .join("")}</ul>`;
  } else {
    recBox.innerHTML = "";
  }

  document.getElementById("out-human").textContent = humanText || "";
  document.getElementById("out-json").textContent = JSON.stringify(report, null, 2);
  document.getElementById("out-tf").textContent = JSON.stringify(tfExternal || {}, null, 2);
}

async function runValidationRequest() {
  const mode = modeSelect.value;
  const minRam = Number(document.getElementById("val-ram").value);
  const minDisk = Number(document.getElementById("val-disk").value);
  const minCpu = Number(document.getElementById("val-cpu").value);
  const targetPath = document.getElementById("val-path").value;
  const diskDevice = document.getElementById("val-disk-device").value;
  const skipOptional = document.getElementById("val-skip-optional").checked;
  const useCustomHw = customHwCheckbox.checked;

  const isRemoteHost = (mode === "host" || mode === "auto") && hostTargetType.value === "remote" && !useCustomHw;

  if (isRemoteHost) {
    const hostPayload = collectHostPayload();
    const res = await fetch("/api/validate-remote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...hostPayload,
        host_id: selectedSavedHostId,
        min_ram_gb: minRam,
        min_disk_gb: minDisk,
        min_cpu_cores: minCpu,
        skip_optional: skipOptional,
      }),
    });
    const data = await res.json();
    document.getElementById("validate-output")?.classList.remove("hidden");

    if (!res.ok) {
      document.getElementById("validate-verdict").innerHTML =
        `<span class="badge badge-err">COMUNICAÇÃO REMOTA</span> <span>${escapeHtml(data.error || res.statusText)}</span>`;
      document.getElementById("checks-tbody").innerHTML = "";
      const artifacts = data.artifacts;
      if (artifacts) {
        document.getElementById("recommendations-box").innerHTML = `
          <p class="muted">Configuração validada. Use os artefatos gerados abaixo na sua rede com acesso SSH ao PC alvo:</p>
          <strong>Comando SSH direto:</strong>
          <pre style="margin:6px 0 12px;">${escapeHtml(artifacts.ssh_command)}</pre>
          <strong>terraform.tfvars:</strong>
          <pre style="margin:6px 0 12px;">${escapeHtml(artifacts.terraform_tfvars)}</pre>
        `;
        document.getElementById("out-json").textContent = JSON.stringify(data.host_config, null, 2);
        document.getElementById("out-tf").textContent = JSON.stringify(artifacts.remote_validate_query, null, 2);
        document.getElementById("out-human").textContent = data.error || "";
      } else {
        document.getElementById("recommendations-box").innerHTML = "";
      }
      loadReports();
      return;
    }

    const report = data.json;
    const exitCode = report.status === "success" ? 0 : report.status === "warning" ? 2 : 1;
    renderReportResult(report, exitCode, JSON.stringify(report, null, 2), data.artifacts?.remote_validate_query);
    loadReports();
    return;
  }

  const localPcLabel = document.getElementById("local-pc-label")?.value.trim() || "";
  const payload = {
    mode,
    min_ram_gb: minRam,
    min_disk_gb: minDisk,
    min_cpu_cores: minCpu,
    path: targetPath,
    disk_device: diskDevice || null,
    skip_optional: skipOptional,
    pc_label: (mode === "host" || mode === "auto") ? localPcLabel : "",
    verbose: true,
  };

  if (useCustomHw) {
    payload.hardware = {
      ram_gb: Number(document.getElementById("hw-ram").value),
      disk_gb: Number(document.getElementById("hw-disk").value),
      cpu_cores: Number(document.getElementById("hw-cpu").value),
      disk_type: document.getElementById("hw-disk-type").value,
      architecture: document.getElementById("hw-arch").value,
      uefi: document.getElementById("hw-uefi").value === "true",
    };
  }

  const res = await fetch("/api/validate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    document.getElementById("validate-output")?.classList.remove("hidden");
    document.getElementById("validate-verdict").textContent = `Erro: ${data.error || res.statusText}`;
    return;
  }

  renderReportResult(data.json, data.exit_code, data.human, data.terraform_external);
  loadReports();
}

document.getElementById("btn-run-validate")?.addEventListener("click", runValidationRequest);

document.getElementById("btn-preset-763")?.addEventListener("click", () => {
  modeSelect.value = "baremetal";
  syncModeVisibility();
  document.getElementById("val-ram").value = "8";
  customHwCheckbox.checked = true;
  customHwBox.classList.remove("hidden");
  document.getElementById("hw-ram").value = "7.63";
  document.getElementById("hw-disk").value = "476.95";
  document.getElementById("hw-cpu").value = "2";
  document.getElementById("hw-disk-type").value = "SSD";
  document.getElementById("hw-arch").value = "x86_64";
  document.getElementById("hw-uefi").value = "true";
  runValidationRequest();
});

async function runSimRequest() {
  const payload = {
    pcs: Number(document.getElementById("sim-pcs").value),
    seed: Number(document.getElementById("sim-seed").value),
    min_ram_gb: Number(document.getElementById("sim-ram").value),
    min_disk_gb: Number(document.getElementById("sim-disk").value),
    min_cpu_cores: Number(document.getElementById("sim-cpu").value),
  };
  const res = await fetch("/api/simulate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  document.getElementById("sim-output")?.classList.remove("hidden");
  document.getElementById("sim-verdict").innerHTML = `
    <span class="badge ${data.majority_approved ? "badge-ok" : "badge-err"}">
      Maioria aprovada: ${data.majority_approved ? "SIM" : "NÃO"}
    </span>
    <span><strong>Total:</strong> ${data.total}</span>
    <span><strong>Aprovados:</strong> ${data.approved} (${data.approval_rate}%)</span>
    <span><strong>Reprovados:</strong> ${data.rejected}</span>
    <span><strong>Duração:</strong> ${data.duration_ms} ms</span>
  `;

  const tbody = document.getElementById("sim-tbody");
  tbody.innerHTML = "";
  const shown = data.pcs.slice(0, 200);
  for (const pc of shown) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(pc.id)}</td>
      <td>${escapeHtml(pc.profile)}</td>
      <td><span class="badge ${pc.valid ? "badge-ok" : "badge-err"}">${pc.valid ? "OK" : "ERRO"}</span></td>
      <td>${pc.score}</td>
      <td>${pc.ram_gb} GB</td>
      <td>${pc.cpu_cores}</td>
      <td>${pc.disk_gb} GB</td>
      <td>${escapeHtml(pc.failed_checks.join(", ") || "-")}</td>
    `;
    tbody.appendChild(tr);
  }
}

document.getElementById("btn-run-sim")?.addEventListener("click", runSimRequest);

async function loadReports() {
  const res = await fetch("/api/reports");
  const data = await res.json();
  const tbody = document.getElementById("reports-tbody");
  tbody.innerHTML = "";
  for (const item of data.items || []) {
    const r = item.report || {};
    const meta = r.metadata || {};
    const pcLabel = item.pc_label || meta.pc_label || meta.hostname || "-";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(item.id)}</td>
      <td>${escapeHtml(item.source)}</td>
      <td>${escapeHtml(pcLabel)}</td>
      <td>${escapeHtml(r.mode || "-")}</td>
      <td>${escapeHtml(r.status || "-")}</td>
      <td>${r.valid ? "SIM" : "NÃO"}</td>
      <td>${r.score ?? "-"}</td>
      <td>${escapeHtml(r.timestamp || item.received_at)}</td>
    `;
    tbody.appendChild(tr);
  }
}

document.getElementById("btn-refresh-reports")?.addEventListener("click", loadReports);

// Initialize UI state and run initial local host validation
syncModeVisibility();
syncTargetTypeVisibility();
syncAuthFields();
runValidationRequest();
