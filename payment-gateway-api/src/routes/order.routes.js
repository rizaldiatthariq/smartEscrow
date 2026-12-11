const express = require("express");
const { PrismaClient } = require("@prisma/client");
const { syncShipmentStatusOnChain } = require("../workers/chainListener");

const router = express.Router();
const prisma = new PrismaClient();

// Lihat semua order (untuk dashboard)
router.get("/", async (req, res) => {
  const orders = await prisma.order.findMany({
    include: { merchant: true },
    orderBy: { createdAt: "desc" },
  });
  return res.json({ success: true, data: orders });
});

// Detail satu order berdasarkan ID atau escrowId
router.get("/:id", async (req, res) => {
  const { id } = req.params;
  const order = await prisma.order.findFirst({
    where: isNaN(id) ? { id } : { escrowId: Number(id) },
    include: { merchant: true },
  });
  if (!order) return res.status(404).json({ error: "Order tidak ditemukan" });
  return res.json({ success: true, data: order });
});

// FASE 4 & 5: Webhook dari courier-dummy-api saat kurir scan SHIPPED / DELIVERED
router.post("/webhook/courier", async (req, res) => {
  const { escrowId, awb, status } = req.body;
  console.log(`\n[WEBHOOK KURIR] Escrow #${escrowId} | Resi: ${awb} -> ${status}`);

  if (!escrowId || !status) {
    return res.status(400).json({ error: "escrowId dan status wajib diisi" });
  }

  try {
    const txHash = await syncShipmentStatusOnChain(Number(escrowId), status);

    await prisma.order.updateMany({
      where: { escrowId: Number(escrowId) },
      data: {
        status,
        awb,
        deliveredAt: status === "DELIVERED" ? new Date() : undefined,
        txHash,
      },
    });

    return res.json({ success: true, escrowId, status, txHash });
  } catch (err) {
    console.error("[WEBHOOK ERROR]", err.message);
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;