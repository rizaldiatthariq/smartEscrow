const { PrismaClient } = require("@prisma/client");
const { getContract, getTxQueue } = require("./chainListener");

const prisma = new PrismaClient();
const DISPUTE_WINDOW_MS = 48 * 60 * 60 * 1000; // 48 jam

function startAutoKeeper() {
  console.log("[AUTO-KEEPER] Worker pencairan otomatis aktif (cek setiap 30 detik)");

  setInterval(async () => {
    const contract = getContract();
    if (!contract) return;

    const cutoff = new Date(Date.now() - DISPUTE_WINDOW_MS);
    const expiredOrders = await prisma.order.findMany({
      where: {
        status: "DELIVERED",
        deliveredAt: { lte: cutoff },
        escrowId: { not: null },
      },
    });

    for (const order of expiredOrders) {
      const enqueueTx = getTxQueue();
      enqueueTx(async () => {
        try {
          console.log(`[AUTO-KEEPER] Mencairkan dana Escrow #${order.escrowId}...`);
          const tx = await contract.releaseFunds(order.escrowId);
          await tx.wait();

          await prisma.order.update({
            where: { id: order.id },
            data: { status: "COMPLETED", txHash: tx.hash },
          });
          console.log(`[AUTO-KEEPER SUKSES] Escrow #${order.escrowId} selesai (Tx: ${tx.hash})`);
        } catch (err) {
          console.error(`[AUTO-KEEPER ERROR] Escrow #${order.escrowId}:`, err.message);
        }
      });
    }
  }, 30_000);
}

module.exports = { startAutoKeeper };