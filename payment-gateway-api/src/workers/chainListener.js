const { ethers } = require("ethers");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const COURIER_API_URL = process.env.COURIER_API_URL || "http://localhost:4001";

const SMART_ESCROW_ABI = [
  "event EscrowCreated(uint256 indexed escrowId, address indexed buyer, address indexed seller, uint256 usdAmountCents, string courier, uint256 receiptTokenId)",
  "function nextEscrowId() external view returns (uint256)",
  "function orders(uint256) external view returns (uint256 escrowId, address buyer, address seller, uint256 usdAmountCents, uint256 lockedWei, uint256 feeWei, uint64 warrantyDuration, uint64 deliveredAt, uint256 receiptTokenId, string courier, string awb, uint8 feePayer, uint8 status)",
  "function assignWaybill(uint256 _escrowId, string calldata _awb) external",
  "function markShipped(uint256 _escrowId) external",
  "function markDelivered(uint256 _escrowId) external",
  "function finalizeOrder(uint256 _escrowId) external",
];

let escrowContract = null;
let txQueue = Promise.resolve();
const inFlightEscrows = new Set();

function enqueueTx(fn) {
  txQueue = txQueue
    .then(fn)
    .catch((err) => console.error("[TX QUEUE ERROR]", err.message));
  return txQueue;
}

async function processLockedEscrow(order) {
  const idNum = Number(order.escrowId);
  if (inFlightEscrows.has(idNum)) return;
  inFlightEscrows.add(idNum);

  enqueueTx(async () => {
    try {
      // Pastikan ulang status on-chain masih LOCKED (0) & AWB masih kosong
      const latest = await escrowContract.orders(idNum);
      if (Number(latest.status) !== 0 || (latest.awb && latest.awb.trim() !== "")) {
        return;
      }

      console.log(
        `\n[SYNC ESCROW #${idNum}] Memesan resi ke Courier API (${latest.courier})...`
      );

      // 1. Cek apakah resi sudah pernah dibuat di courier-dummy-api, jika belum lakukan booking
      let shipment = null;
      const listRes = await fetch(`${COURIER_API_URL}/v1/shipments`);
      if (listRes.ok) {
        const listJson = await listRes.json();
        if (Array.isArray(listJson.data)) {
          shipment = listJson.data.find((s) => Number(s.escrowId) === idNum) || null;
        }
      }

      if (!shipment) {
        const bookRes = await fetch(`${COURIER_API_URL}/v1/shipments/book`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            escrowId: idNum,
            courier: latest.courier,
            buyerAddress: latest.buyer,
            sellerAddress: latest.seller,
            usdAmountCents: Number(latest.usdAmountCents),
          }),
        });

        const bookJson = await bookRes.json();
        if (!bookRes.ok || !bookJson.data?.awb) {
          throw new Error(bookJson.error || "Gagal mendapatkan AWB dari Courier API");
        }
        shipment = bookJson.data;
      }

      // 2. Suntikkan nomor resi (AWB) ke SmartEscrow on-chain
      console.log(`[ON-CHAIN] Mengirim assignWaybill(#${idNum}, "${shipment.awb}")...`);
      const tx = await escrowContract.assignWaybill(idNum, shipment.awb);
      await tx.wait();

      // 3. Sinkronkan ke database Prisma (pencocokan wallet case-insensitive)
      const pendingOrders = await prisma.order.findMany({
        where: { status: "PENDING_PAYMENT" },
        include: { merchant: true },
        orderBy: { createdAt: "desc" },
      });

      const matchedOrder = pendingOrders.find(
        (o) =>
          o.merchant?.walletAddress &&
          o.merchant.walletAddress.toLowerCase() === latest.seller.toLowerCase()
      );

      if (matchedOrder) {
        await prisma.order.update({
          where: { id: matchedOrder.id },
          data: {
            escrowId: idNum,
            buyerAddress: latest.buyer,
            awb: shipment.awb,
            status: "AWAITING_PICKUP",
            txHash: tx.hash,
          },
        });
      }

      console.log(
        `[AUTO-WAYBILL SUKSES] Escrow #${idNum} -> Resi ${shipment.awb} (Tx: ${tx.hash})`
      );
    } catch (err) {
      console.error(`[AUTO-WAYBILL GAGAL] Escrow #${idNum}:`, err.message);
    } finally {
      inFlightEscrows.delete(idNum);
    }
  });
}

async function scanPendingOnChainEscrows() {
  if (!escrowContract) return;
  try {
    const nextId = Number(await escrowContract.nextEscrowId());
    for (let id = 1; id < nextId; id++) {
      const order = await escrowContract.orders(id);
      const statusCode = Number(order.status);
      const hasAwb = Boolean(order.awb && order.awb.trim() !== "");

      // Status 0 = LOCKED (menunggu kode booking kurir)
      if (statusCode === 0 && !hasAwb) {
        await processLockedEscrow(order);
      }
    }
  } catch (err) {
    console.error("[CHAIN POLLING ERROR]", err.message);
  }
}

function startChainListener() {
  const rpcUrl = process.env.RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
  const privateKey = process.env.GATEWAY_PRIVATE_KEY;
  const contractAddress = process.env.SMART_ESCROW_ADDRESS;

  if (!contractAddress || !privateKey) {
    console.warn(
      "[CHAIN LISTENER] SMART_ESCROW_ADDRESS atau GATEWAY_PRIVATE_KEY kosong di .env."
    );
    return;
  }

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(privateKey, provider);
  escrowContract = new ethers.Contract(contractAddress, SMART_ESCROW_ABI, wallet);

  console.log(
    `[CHAIN LISTENER] Aktif memindai SmartEscrow di ${contractAddress} (Operator: ${wallet.address})`
  );

  // Jalankan pemindaian awal segera (menangkap Escrow #1 & #2) lalu ulangi tiap 10 detik
  scanPendingOnChainEscrows();
  setInterval(scanPendingOnChainEscrows, 10000);
}

async function syncShipmentStatusOnChain(escrowId, status) {
  if (!escrowContract) throw new Error("SmartEscrow contract belum terhubung");

  return enqueueTx(async () => {
    const tx =
      status === "SHIPPED"
        ? await escrowContract.markShipped(escrowId)
        : await escrowContract.markDelivered(escrowId);
    const receipt = await tx.wait();
    return receipt.hash;
  });
}

function getContract() {
  return escrowContract;
}

function getTxQueue() {
  return enqueueTx;
}

module.exports = {
  startChainListener,
  syncShipmentStatusOnChain,
  getContract,
  getTxQueue,
};