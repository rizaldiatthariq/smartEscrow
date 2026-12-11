const express = require("express");
const fs = require("fs");
const path = require("path");

const router = express.Router();
const DATA_PATH = path.join(__dirname, "..", "data", "shipment.json");
const GATEWAY_WEBHOOK_URL = "http://localhost:4000/api/orders/webhook/courier";

function readShipments() {
  if (!fs.existsSync(DATA_PATH)) return [];
  const raw = fs.readFileSync(DATA_PATH, "utf-8");
  return raw.trim() ? JSON.parse(raw) : [];
}

function writeShipments(data) {
  fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
}

// FASE 4 & 5: Simulasi Kurir Scan Paket (SHIPPED -> DELIVERED) + Kirim Webhook ke Gateway
router.patch("/:awb/status", async (req, res) => {
  const { awb } = req.params;
  const { status } = req.body;

  if (!["SHIPPED", "DELIVERED"].includes(status)) {
    return res.status(400).json({ error: "Status harus SHIPPED atau DELIVERED" });
  }

  const shipments = readShipments();
  const index = shipments.findIndex((s) => s.awb === awb);
  if (index === -1) return res.status(404).json({ error: "Nomor resi tidak ditemukan" });

  shipments[index].status = status;
  shipments[index].history.push({
    status,
    note:
      status === "SHIPPED"
        ? "Paket telah di-scan kurir dan sedang dalam perjalanan"
        : "Paket telah tiba di tujuan (Masa sanggah 48 jam dimulai)",
    timestamp: new Date().toISOString(),
  });
  writeShipments(shipments);

  console.log(`[SCAN KURIR] Resi ${awb} (Escrow #${shipments[index].escrowId}) -> ${status}`);

  // Kirim Webhook otomatis ke Payment Gateway (port 4000)
  let webhookResult = { delivered: false, info: "Gateway belum aktif" };
  try {
    const response = await fetch(GATEWAY_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        escrowId: shipments[index].escrowId,
        awb: shipments[index].awb,
        courier: shipments[index].courier,
        status,
      }),
    });
    webhookResult = { delivered: response.ok, statusCode: response.status };
    console.log(`[WEBHOOK SENT] Ke Gateway -> HTTP ${response.status}`);
  } catch (err) {
    console.log(`[WEBHOOK SKIPPED] Gateway belum menyala (${err.message})`);
  }

  return res.json({ success: true, data: shipments[index], webhook: webhookResult });
});

module.exports = router;