const express = require("express");
const fs = require("fs");
const path = require("path");

const router = express.Router();
const DATA_PATH = path.join(__dirname, "..", "data", "shipment.json");

function readShipments() {
  if (!fs.existsSync(DATA_PATH)) return [];
  const raw = fs.readFileSync(DATA_PATH, "utf-8");
  return raw.trim() ? JSON.parse(raw) : [];
}

function writeShipments(data) {
  fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
}

// FASE 3: Auto-Booking Resi oleh Payment Gateway
router.post("/book", (req, res) => {
  const { escrowId, courier, buyerAddress, sellerAddress, usdAmountCents } = req.body;

  if (!escrowId || !courier) {
    return res.status(400).json({ error: "escrowId dan courier wajib diisi" });
  }

  const shipments = readShipments();
  const prefix = courier.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4) || "EXP";
  const randomDigits = Math.floor(100000 + Math.random() * 900000);
  const awb = `${prefix}-${randomDigits}`;

  const newShipment = {
    awb,
    escrowId: Number(escrowId),
    courier: courier.toUpperCase(),
    buyerAddress,
    sellerAddress,
    usdAmountCents,
    status: "AWAITING_PICKUP",
    history: [
      {
        status: "AWAITING_PICKUP",
        note: "Kode booking terbit otomatis, menunggu Seller menyerahkan paket",
        timestamp: new Date().toISOString(),
      },
    ],
  };

  shipments.push(newShipment);
  writeShipments(shipments);

  console.log(`[BOOKING SUKSES] Escrow #${escrowId} -> Resi: ${awb} (${newShipment.courier})`);
  return res.status(201).json({ success: true, data: newShipment });
});

// Lihat semua daftar pengiriman
router.get("/", (req, res) => {
  const shipments = readShipments();
  return res.json({ success: true, total: shipments.length, data: shipments });
});

// Lacak detail satu resi berdasarkan nomor AWB
router.get("/:awb", (req, res) => {
  const shipments = readShipments();
  const found = shipments.find((s) => s.awb === req.params.awb);
  if (!found) return res.status(404).json({ error: "Nomor resi tidak ditemukan" });
  return res.json({ success: true, data: found });
});

module.exports = router;