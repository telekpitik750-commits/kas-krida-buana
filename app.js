const PROJECT_ID = "kas-krida-buana";
const DOMAIN = "https://firestore." + "googleapis" + ".com";
const BASE_URL = `${DOMAIN}/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
let pinBendahara = "123456", isAdmin = false, transactions = [], members = ["Kas Umum / Non-Anggota", "Andi Pratama", "Budi Santoso", "Citra Lestari"], targetIuran = 10000, lastTxHash = "", isSyncing = false, teksWaTunggakan = "";
const formatRupiah = (n) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
const el = (id) => document.getElementById(id);

function switchTab(tabId) {
  document.querySelectorAll(".nav-item").forEach((btn) => {
    const isActive = btn.dataset.tab === tabId;
    btn.classList.toggle("active", isActive);
    if (isActive && el("headerSubtitle")) {
      el("headerSubtitle").textContent = btn.dataset.title || "Kas Krida Buana";
    }
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === tabId);
  });
  const hideFilter = tabId === "tab-input" || tabId === "tab-pengaturan";
  if (el("globalFilterBar")) {
    el("globalFilterBar").style.display = hideFilter ? "none" : "flex";
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

document.querySelectorAll(".goto-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.goto));
});

document.querySelectorAll(".hero-quick-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (btn.dataset.tipe && el("tipe")) el("tipe").value = btn.dataset.tipe;
    switchTab(btn.dataset.goto);
  });
});

function promptLogin() {
  const input = prompt("Masukkan PIN Bendahara:");
  if (input === pinBendahara) {
    sessionStorage.setItem("kb_auth", pinBendahara);
    updateAuthUI();
  } else if (input !== null) {
    alert("PIN salah! Anda tetap dalam Mode Baca.");
  }
}

document.querySelectorAll(".trigger-login-btn").forEach((btn) => {
  btn.addEventListener("click", promptLogin);
});

function updateAuthUI() {
  isAdmin = sessionStorage.getItem("kb_auth") === pinBendahara;
  el("authIcon").textContent = isAdmin ? "lock_open" : "lock";
  el("authText").textContent = isAdmin ? "Keluar" : "Login";

  if (el("txForm")) el("txForm").style.display = isAdmin ? "flex" : "none";
  if (el("inputLockedMsg")) el("inputLockedMsg").style.display = isAdmin ? "none" : "flex";
  if (el("settingAdminContent")) el("settingAdminContent").style.display = isAdmin ? "flex" : "none";
  if (el("settingLockedMsg")) el("settingLockedMsg").style.display = isAdmin ? "none" : "flex";

  document.querySelectorAll(".col-aksi").forEach((c) => (c.style.display = isAdmin ? "" : "none"));
  render();
}

el("authBtn").onclick = () => {
  if (isAdmin) {
    sessionStorage.removeItem("kb_auth");
    updateAuthUI();
    return;
  }
  promptLogin();
};

const today = new Date(), yyyy = today.getFullYear(), mm = String(today.getMonth() + 1).padStart(2, "0"), dd = String(today.getDate()).padStart(2, "0");
el("tanggal").value = `${yyyy}-${mm}-${dd}`;
el("filterBulan").value = `${yyyy}-${mm}`;
renderMembers();
updateAuthUI();

async function fetchAllTransactions() {
  let allDocs = [], pageToken = "";
  do {
    const res = await fetch(`${BASE_URL}/transaksi?pageSize=1000${pageToken ? `&pageToken=${pageToken}` : ""}`);
    if (!res.ok) throw new Error("Gagal ambil data");
    const data = await res.json();
    if (data.documents) allDocs.push(...data.documents);
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return allDocs;
}

async function syncFromCloud() {
  if (isSyncing) return;
  isSyncing = true;
  try {
    const [sRes, allDocs] = await Promise.all([fetch(`${BASE_URL}/pengaturan/umum`), fetchAllTransactions()]);
    let needRender = false;
    if (sRes.ok) {
      const sData = await sRes.json();
      if (sData.fields?.pinBendahara?.stringValue) {
        pinBendahara = sData.fields.pinBendahara.stringValue;
        updateAuthUI();
      }
      if (sData.fields?.targetIuran) {
        const newTarget = Number(sData.fields.targetIuran.integerValue || 10000);
        if (newTarget !== targetIuran) { targetIuran = newTarget; needRender = true; }
        if (document.activeElement !== el("targetIuranInput")) el("targetIuranInput").value = targetIuran;
      }
      if (sData.fields?.members?.arrayValue?.values) {
        const newMembers = sData.fields.members.arrayValue.values.map((v) => v.stringValue);
        if (JSON.stringify(newMembers) !== JSON.stringify(members)) { members = newMembers; renderMembers(); needRender = true; }
      }
    }
    const newTx = allDocs.map((d) => {
      const f = d.fields;
      return { id: d.name.split("/").pop(), createdAt: Number(f.createdAt?.integerValue || 0), tanggal: f.tanggal?.stringValue || "", anggota: f.anggota?.stringValue || "", tipe: f.tipe?.stringValue || "masuk", kategori: f.kategori?.stringValue || "", keterangan: f.keterangan?.stringValue || "", nominal: Number(f.nominal?.integerValue || 0) };
    });
    const newHash = JSON.stringify(newTx);
    if (newHash !== lastTxHash) { transactions = newTx; lastTxHash = newHash; needRender = true; }
    if (needRender) { render(); if (el("rekapBulanBox").style.display === "block") renderRekapBulan(); }
  } catch (e) { console.error(e); } finally { isSyncing = false; }
}

async function saveSettings() {
  await fetch(`${BASE_URL}/pengaturan/umum`, {
    method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { pinBendahara: { stringValue: pinBendahara }, targetIuran: { integerValue: String(targetIuran) }, members: { arrayValue: { values: members.map((m) => ({ stringValue: m })) } } } })
  });
}

function renderMembers() {
  el("jumlahAnggota").textContent = members.length;
  const selIn = el("anggota"), selFil = el("filterAnggota"), curIn = selIn.value, curFil = selFil.value;
  selIn.innerHTML = ""; selFil.innerHTML = `<option value="">Semua Anggota</option>`;
  members.forEach((n) => { selIn.innerHTML += `<option value="${n}">${n}</option>`; selFil.innerHTML += `<option value="${n}">${n}</option>`; });
  if (curIn && members.includes(curIn)) selIn.value = curIn;
  selFil.value = curFil;
  el("memberList").innerHTML = members.map((n) => `<span class="chip">${n} <button type="button" data-nama="${n}">×</button></span>`).join("");
}

function render() {
  const bulan = el("filterBulan").value, fNama = el("filterAnggota").value;
  const searchQ = (el("memberSearchInput")?.value || "").trim().toLowerCase();
  el("labelTargetIuran").textContent = formatRupiah(targetIuran);
  const labelPeriode = bulan || "Semua Bulan";
  if (el("heroPeriodeLabel")) el("heroPeriodeLabel").textContent = labelPeriode;

  const sorted = [...transactions].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.createdAt - b.createdAt);
  let saldo = 0;
  const withSaldo = sorted.map((t) => ({ ...t, saldoBerjalan: (saldo += t.tipe === "masuk" ? t.nominal : -t.nominal) }));
  const filtered = withSaldo.filter((t) => (!bulan || t.tanggal.startsWith(bulan)) && (!fNama || t.anggota === fNama));
  let masuk = 0, keluar = 0;
  const rekap = {};
  members.forEach((m) => { if (m !== "Kas Umum / Non-Anggota") rekap[m] = 0; });

  el("txBody").innerHTML = filtered.map((t) => {
    if (t.tipe === "masuk") { masuk += t.nominal; if (t.kategori === "Iuran Kas" && rekap[t.anggota] !== undefined) rekap[t.anggota] += t.nominal; } else keluar += t.nominal;
    const aksiTd = isAdmin ? `<td><button data-id="${t.id}" class="hapus">Hapus</button></td>` : "";
    return `<tr><td>${t.tanggal}</td><td><strong>${t.anggota}</strong></td><td>${t.kategori} - ${t.keterangan}</td><td class="text-in">${t.tipe === "masuk" ? formatRupiah(t.nominal) : "-"}</td><td class="text-out">${t.tipe === "keluar" ? formatRupiah(t.nominal) : "-"}</td><td><strong>${formatRupiah(t.saldoBerjalan)}</strong></td>${aksiTd}</tr>`;
  }).join("");

  const belumList = [];
  let totalAnggota = 0, lunasCount = 0, totalKurang = 0;
  el("rekapAnggotaBody").innerHTML = Object.entries(rekap)
    .filter(([n]) => (!fNama || n === fNama) && (!searchQ || n.toLowerCase().includes(searchQ)))
    .map(([n, setor]) => {
      totalAnggota++;
      const kurang = Math.max(0, targetIuran - setor);
      totalKurang += kurang;
      if (kurang === 0) lunasCount++;
      if (kurang > 0) belumList.push(setor > 0 ? `${n} (kurang ${formatRupiah(kurang)})` : `${n} (belum setor)`);
      const badge = setor >= targetIuran ? `<span class="badge-lunas">Lunas</span>` : setor > 0 ? `<span class="badge-kurang">Kurang ${formatRupiah(kurang)}</span>` : `<span class="badge-belum">Belum Setor</span>`;
      return `<tr><td><strong>${n}</strong></td><td>${formatRupiah(setor)}</td><td>${formatRupiah(kurang)}</td><td>${badge}</td></tr>`;
    }).join("");

  const pct = totalAnggota > 0 ? Math.round((lunasCount / totalAnggota) * 100) : 0;
  if (el("progressPercent")) el("progressPercent").textContent = `${pct}%`;
  if (el("progressBar")) el("progressBar").style.width = `${pct}%`;
  if (el("progressSubText")) el("progressSubText").textContent = `${lunasCount} dari ${totalAnggota} anggota lunas (Target ${formatRupiah(targetIuran)})`;
  if (el("heroSubText")) el("heroSubText").textContent = `${lunasCount} dari ${totalAnggota} anggota lunas periode ini`;
  if (el("iuranCountSummary")) el("iuranCountSummary").textContent = `${lunasCount} / ${totalAnggota} Lunas`;
  if (el("iuranKurangSummary")) el("iuranKurangSummary").textContent = `Kurang ${formatRupiah(totalKurang)}`;

  el("periodeBelumBayar").textContent = labelPeriode;
  if (belumList.length === 0) {
    el("belumBayarBox").className = "alert-box alert-ok";
    el("alertTitle").textContent = "✅ Semua Anggota Lunas";
    el("listBelumBayar").innerHTML = "Semua anggota sudah lunas pada periode ini!";
    el("copyTunggakanBtn").style.display = "none";
    if (el("belumBadgeCount")) {
      el("belumBadgeCount").className = "badge-lunas";
      el("belumBadgeCount").textContent = "Semua lunas";
    }
  } else {
    el("belumBayarBox").className = "alert-box alert-err";
    el("alertTitle").textContent = "⚠️ Belum Lunas / Belum Bayar";
    el("listBelumBayar").innerHTML = belumList.map((item, i) => `${i + 1}. ${item}`).join("<br>");
    el("copyTunggakanBtn").style.display = "inline-flex";
    if (el("belumBadgeCount")) {
      el("belumBadgeCount").className = "badge-kurang";
      el("belumBadgeCount").textContent = `${belumList.length} belum lunas`;
    }
    teksWaTunggakan = `*Info Kas Krida Buana (${labelPeriode})*\nTarget: ${formatRupiah(targetIuran)}\n\nBelum lunas:\n` + belumList.map((item, i) => `${i + 1}. ${item}`).join("\n");
  }

  const saldoAkhir = masuk - keluar;
  el("totalMasuk").textContent = formatRupiah(masuk);
  el("totalKeluar").textContent = formatRupiah(keluar);
  el("saldoAkhir").textContent = formatRupiah(saldoAkhir);
  if (el("ledgerMasuk")) el("ledgerMasuk").textContent = `+${formatRupiah(masuk)}`;
  if (el("ledgerKeluar")) el("ledgerKeluar").textContent = `-${formatRupiah(keluar)}`;
  if (el("ledgerSaldo")) el("ledgerSaldo").textContent = formatRupiah(saldoAkhir);
}

function renderRekapBulan() {
  const perBulan = {};
  transactions.forEach((t) => {
    const bln = (t.tanggal || "").slice(0, 7);
    if (!bln) return;
    if (!perBulan[bln]) perBulan[bln] = { masuk: 0, keluar: 0 };
    if (t.tipe === "masuk") perBulan[bln].masuk += t.nominal; else perBulan[bln].keluar += t.nominal;
  });
  const daftarBulan = Object.keys(perBulan).sort();
  if (!daftarBulan.length) { el("rekapBulanBody").innerHTML = `<tr><td colspan="5">Belum ada data transaksi.</td></tr>`; return; }
  let saldoKumulatif = 0;
  el("rekapBulanBody").innerHTML = daftarBulan.map((bln) => {
    const d = perBulan[bln], selisih = d.masuk - d.keluar; saldoKumulatif += selisih;
    return `<tr><td><button type="button" class="btn-soft-primary" onclick="pilihBulan('${bln}')">${bln}</button></td><td>${formatRupiah(d.masuk)}</td><td>${formatRupiah(d.keluar)}</td><td>${formatRupiah(selisih)}</td><td><strong>${formatRupiah(saldoKumulatif)}</strong></td></tr>`;
  }).reverse().join("");
}

window.pilihBulan = (bln) => { el("filterBulan").value = bln; render(); switchTab("tab-bukukas"); };
el("copyTunggakanBtn").onclick = () => { navigator.clipboard.writeText(teksWaTunggakan); alert("Daftar disalin! Silakan paste di WhatsApp."); };
el("toggleRekapBulan").onclick = () => { const box = el("rekapBulanBox"), buka = box.style.display === "none"; box.style.display = buka ? "block" : "none"; el("toggleRekapBulan").textContent = buka ? "Tutup" : "Tampilkan"; if (buka) renderRekapBulan(); };
el("saveTargetBtn").onclick = async () => { if (!isAdmin) return; targetIuran = Number(el("targetIuranInput").value) || 0; render(); await saveSettings(); alert("Target tersimpan!"); };
el("savePinBtn").onclick = async () => {
  if (!isAdmin) return;
  const baru = el("newPinInput").value.trim();
  if (baru.length < 4) return alert("PIN minimal 4 digit!");
  pinBendahara = baru; sessionStorage.setItem("kb_auth", pinBendahara); el("newPinInput").value = "";
  await saveSettings(); alert("PIN Bendahara berhasil diperbarui!");
};
el("memberForm").onsubmit = async (e) => { e.preventDefault(); if (!isAdmin) return; const n = el("newMemberName").value.trim(); if (n && !members.includes(n)) { members.push(n); renderMembers(); render(); await saveSettings(); } el("newMemberName").value = ""; };
el("memberList").onclick = async (e) => { if (e.target.tagName === "BUTTON") { if (!isAdmin) return; members = members.filter((m) => m !== e.target.dataset.nama); renderMembers(); render(); await saveSettings(); } };
el("txForm").onsubmit = async (e) => {
  e.preventDefault(); if (!isAdmin) return;
  const btn = e.target.querySelector("button[type='submit']"); btn.disabled = true; btn.textContent = "Menyimpan...";
  try {
    await fetch(`${BASE_URL}/transaksi`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { createdAt: { integerValue: String(Date.now()) }, tanggal: { stringValue: el("tanggal").value }, anggota: { stringValue: el("anggota").value }, tipe: { stringValue: el("tipe").value }, kategori: { stringValue: el("kategori").value }, keterangan: { stringValue: el("keterangan").value.trim() }, nominal: { integerValue: String(Number(el("nominal").value)) } } })
    });
    el("keterangan").value = ""; el("nominal").value = ""; await syncFromCloud(); alert("Transaksi berhasil disimpan!");
  } finally { btn.disabled = false; btn.textContent = "Simpan Data"; }
};
el("txBody").onclick = async (e) => { if (e.target.classList.contains("hapus")) { if (!isAdmin || !confirm("Hapus transaksi ini?")) return; e.target.disabled = true; e.target.textContent = "..."; await fetch(`${BASE_URL}/transaksi/${e.target.dataset.id}`, { method: "DELETE" }); await syncFromCloud(); } };
el("filterBulan").onchange = render; el("filterAnggota").onchange = render;
if (el("memberSearchInput")) el("memberSearchInput").oninput = render;
el("resetFilter").onclick = () => { el("filterBulan").value = ""; el("filterAnggota").value = ""; render(); };
el("exportCsv").onclick = () => {
  const bulan = el("filterBulan").value || "semua", rows = [["Tanggal", "Anggota", "Tipe", "Kategori", "Keterangan", "Nominal"]];
  transactions.filter((t) => bulan === "semua" || t.tanggal.startsWith(bulan)).forEach((t) => rows.push([t.tanggal, t.anggota, t.tipe, t.kategori, (t.keterangan || "").replace(/,/g, ";"), t.nominal]));
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" })); a.download = `kas-krida-buana-${bulan}.csv`; a.click();
};
syncFromCloud();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") syncFromCloud(); });
setInterval(() => { if (document.visibilityState === "visible") syncFromCloud(); }, 60000);
