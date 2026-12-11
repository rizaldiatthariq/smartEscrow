const { ethers } = require("ethers");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const COURIER_API_URL = process.env.COURIER_API_URL || "http://localhost:4001";

const SMART_ESCROW_ABI = [
  "event EscrowCreated(uint256 indexed escrowId, address indexed buyer, address indexed seller, uint256 usdAmountCents, uint256 ethLocked, string courier)",
  "function assignWaybill(uint256 escrowId, string calldata awb) external",
  "function markShipped(uint256 escrowId) external",
  "function markDelivered(uint256 escrowId) external",
  "function releaseFunds(uint256 escrowId) external",
  "function getEthUsdPrice() external view returns (uint256)",
];

let escrowContract = null;
let txQueue = Promise.resolve();

function enqueueTx(fn) {
  txQueue = txQueue.then(fn).catch((err) => console.error("[TX QUEUE ERROR]", err.message));
  return txQueue;
}

function startChainListener() {
  const rpcUrl = process.env.RPC_URL || "http://127.0.0.1:8545";
  const privateKey = process.env.GATEWAY_PRIVATE_KEY;
  const contractAddress = process.env.SMART_ESCROW_ADDRESS;

  if (!contractAddress) {
    console.warn("[CHAIN LISTENER] SMART_ESCROW_ADDRESS kosong di .env. Listener belum aktif.");
    return;
  }

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(privateKey, provider);
  escrowContract = new ethers.Contract(contractAddress, SMART_ESCROW_ABI, wallet);

  console.log(`[CHAIN LISTENER] Aktif mendengarkan SmartEscrow di ${contractAddress}`);

  // FASE 3 OTOMATIS: Buyer selesai bayar -> Booking resi -> Suntik AWB ke kontrak
  escrowContract.on("EscrowCreated", (escrowId, buyer, seller, usdAmountCents, ethLocked, courier) => {
    const idNum = Number(escrowId);
    console.log(`\n[EVENT] EscrowCreated #${idNum} | Kurir: ${courier} | Buyer: ${buyer}`);

    enqueueTx(async () => {
      try {
        // 1. Auto-booking ke courier-dummy-api
        const res = await fetch(`${COURIER_API_URL}/v1/shipments/book`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            escrowId: idNum,
            courier,
            buyerAddress: buyer,
            sellerAddress: seller,
            usdAmountCents: Number(usdAmountCents),
          }),
        });
        const { data: shipment } = await res.json();

        // 2. Suntikkan nomor resi ke Smart Contract
        const tx = await escrowContract.assignWaybill(idNum, shipment.awb);
        await tx.wait();

        // 3. Sinkronkan ke database Prisma
        const pendingOrder = await prisma.order.findFirst({
          where: { status: "PENDING_PAYMENT", merchant: { walletAddress: seller } },
          orderBy: { createdAt: "desc" },
        });

        if (pendingOrder) {
          await prisma.order.update({
            where: { id: pendingOrder.id },
            data: {
              escrowId: idNum,
              buyerAddress: buyer,
              awb: shipment.awb,
              status: "LOCKED",
              txHash: tx.hash,
            },
          });
        }

        console.log(`[AUTO-WAYBILL SUKSES] Escrow #${idNum} -> Resi ${shipment.awb} (Tx: ${tx.hash})`);
      } catch (err) {
        console.error(`[AUTO-WAYBILL GAGAL] Escrow #${idNum}:`, err.message);
      }
    });
  });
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

module.exports = { startChainListener, syncShipmentStatusOnChain, getContract, getTxQueue };