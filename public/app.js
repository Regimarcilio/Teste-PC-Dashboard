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

function statusBadge(status, valid) {
  if (status === "success") return `<span class="badge badge-ok">SUCESSO (exit 0)</span>`;
  if (status === "warning") return `<span class="badge badge-warn">ATENÇÃO (exit 2)</span>`;
  return `<span class="badge badge-err">ERRO (exit 1) · Válido: ${valid ? "SIM" : "NÃO"}</span>`;
}

async function runValidationRequest() {
  const mode = document.getElementById("val-mode").value;
  const minRam = Number(document.getElementById("val-ram").value);
  const minDisk = Number(document.getElementById("val-disk").value);
  const minCpu = Number(document.getElementById("val-cpu").value);
  const targetPath = document.getElementById("val-path").value;
  const diskDevice = document.getElementById("val-disk-device").value;
  const skipOptional = document.getElementById("val-skip-optional").checked;
  const useCustomHw = customHwCheckbox.checked;

  const payload = {
    mode,
    min_ram_gb: minRam,
    min_disk_gb: minDisk,
    min_cpu_cores: minCpu,
    path: targetPath,
    disk_device: diskDevice || null,
    skip_optional: skipOptional,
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

  document.getElementById("validate-output")?.classList.remove("hidden");
  const report = data.json;

  document.getElementById("validate-verdict").innerHTML = `
    ${statusBadge(report.status, report.valid)}
    <span><strong>Modo:</strong> ${report.mode}</span>
    <span><strong>Score:</strong> ${report.score}/100</span>
    <span><strong>Válido:</strong> ${report.valid ? "SIM" : "NÃO"}</span>
    <span><strong>Exit code:</strong> ${data.exit_code}</span>
  `;

  const tbody = document.getElementById("checks-tbody");
  tbody.innerHTML = "";
  for (const check of Object.values(report.checks)) {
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
      <td>${check.name}</td>
      <td>${check.severity}${check.advisory ? " (advisory)" : ""}</td>
      <td>${String(check.value)}</td>
      <td>${check.required}</td>
      <td>${check.message}</td>
    `;
    tbody.appendChild(tr);
  }

  const recBox = document.getElementById("recommendations-box");
  if (report.recommendations?.length) {
    recBox.innerHTML = `<strong>Recomendações:</strong><ul>${report.recommendations
      .map((r) => `<li>${r}</li>`)
      .join("")}</ul>`;
  } else {
    recBox.innerHTML = "";
  }

  document.getElementById("out-human").textContent = data.human;
  document.getElementById("out-json").textContent = JSON.stringify(report, null, 2);
  document.getElementById("out-tf").textContent = JSON.stringify(data.terraform_external, null, 2);
}

document.getElementById("btn-run-validate")?.addEventListener("click", runValidationRequest);

document.getElementById("btn-preset-763")?.addEventListener("click", () => {
  document.getElementById("val-mode").value = "baremetal";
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
      <td>${pc.id}</td>
      <td>${pc.profile}</td>
      <td><span class="badge ${pc.valid ? "badge-ok" : "badge-err"}">${pc.valid ? "OK" : "ERRO"}</span></td>
      <td>${pc.score}</td>
      <td>${pc.ram_gb} GB</td>
      <td>${pc.cpu_cores}</td>
      <td>${pc.disk_gb} GB</td>
      <td>${pc.failed_checks.join(", ") || "-"}</td>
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
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${item.id}</td>
      <td>${item.source}</td>
      <td>${r.mode || "-"}</td>
      <td>${r.status || "-"}</td>
      <td>${r.valid ? "SIM" : "NÃO"}</td>
      <td>${r.score ?? "-"}</td>
      <td>${r.timestamp || item.received_at}</td>
    `;
    tbody.appendChild(tr);
  }
}

document.getElementById("btn-refresh-reports")?.addEventListener("click", loadReports);

// Run initial validation on page load
runValidationRequest();
