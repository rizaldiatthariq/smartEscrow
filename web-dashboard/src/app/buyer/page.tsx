"use client";

import { useState, useEffect, useCallback } from "react";
import {
  useAccount,
  useConnect,
  usePublicClient,
  useWriteContract,
  useWaitForTransactionReceipt,
} from "wagmi";
import { injected } from "wagmi/connectors";
import {
  SMART_ESCROW_ADDRESS,
  SMART_ESCROW_ABI,
  ESCROW_NFT_ADDRESS,
  ESCROW_NFT_ABI,
} from "@/config/contracts";
import { fetchOrders } from "@/services/gatewayApi";

const ONCHAIN_ESCROW_READ_ABI = [
  {
    name: "nextEscrowId",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "orders",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "", type: "uint256" }],
    outputs: [
      { name: "escrowId", type: "uint256" },
      { name: "buyer", type: "address" },
      { name: "seller", type: "address" },
      { name: "usdAmountCents", type: "uint256" },
      { name: "lockedWei", type: "uint256" },
      { name: "feeWei", type: "uint256" },
      { name: "warrantyDuration", type: "uint64" },
      { name: "deliveredAt", type: "uint64" },
      { name: "receiptTokenId", type: "uint256" },
      { name: "courier", type: "string" },
      { name: "awb", type: "string" },
      { name: "feePayer", type: "uint8" },
      { name: "status", type: "uint8" },
    ],
  },
] as const;

const ERC721_OWNER_ABI = [
  {
    name: "ownerOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ name: "", type: "address" }],
  },
] as const;

const ONCHAIN_STATUS_LABELS: Record<number, string> = {
  0: "LOCKED",
  1: "AWAITING_PICKUP",
  2: "SHIPPED",
  3: "DELIVERED",
  4: "DISPUTED",
  5: "COMPLETED",
  6: "REFUNDED",
};

interface EnrichedBuyerOrder {
  id: string;
  escrowId: number | null;
  receiptTokenId: number | null;
  itemName: string;
  usdAmountCents: number;
  courier: string;
  awb?: string;
  status: string;
  merchant?: {
    name?: string;
    walletAddress?: string;
  };
  hasReceiptNft: boolean;
  warrantyDuration: number;
  warrantyExpiry: number | null; // Unix timestamp dalam detik
  onChainState: number | null;
}

export default function BuyerPage() {
  const { address, isConnected } = useAccount();
  const { connect } = useConnect();
  const publicClient = usePublicClient();

  const [myOrders, setMyOrders] = useState<EnrichedBuyerOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));

  // State Modal Preview NFT-Resi / Warranty
  const [nftImage, setNftImage] = useState<string | null>(null);
  const [nftMeta, setNftMeta] = useState<any>(null);
  const [activeNftId, setActiveNftId] = useState<number | null>(null);

  // State Form Klaim Garansi (Dispute)
  const [openClaimBox, setOpenClaimBox] = useState<Record<string, boolean>>({});
  const [disputeReason, setDisputeReason] = useState<Record<string, string>>({});

  // Input Cepat Order ID untuk Pembayaran
  const [quickOrderId, setQuickOrderId] = useState("");

  const { data: hash, writeContract, isPending, error: txError } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  // Perbarui timer setiap 15 detik untuk akurasi status garansi
  useEffect(() => {
    const interval = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  const loadMyOrders = useCallback(async () => {
    if (!isConnected || !address) {
      setMyOrders([]);
      return;
    }

    setLoading(true);
    try {
      const normalizedUser = address.toLowerCase();
      const verifiedOrders: EnrichedBuyerOrder[] = [];
      const seenEscrowIds = new Set<number>();

      // Ambil metadata tambahan dari database backend (jika tersedia)
      let dbOrders: any[] = [];
      try {
        const res = await fetchOrders();
        if (res?.success && Array.isArray(res.data)) {
          dbOrders = res.data;
        }
      } catch {
        // Tetap lanjutkan pembacaan langsung dari blockchain meskipun API offline
      }

      // 1. Pindai langsung seluruh transaksi Escrow dari kontrak SmartEscrow di Sepolia
      if (publicClient) {
        try {
          const nextIdRaw = await publicClient.readContract({
            address: SMART_ESCROW_ADDRESS,
            abi: ONCHAIN_ESCROW_READ_ABI,
            functionName: "nextEscrowId",
          });

          const totalEscrows = Number(nextIdRaw) - 1;

          for (let id = 1; id <= totalEscrows; id++) {
            const escrowInfo: any = await publicClient.readContract({
              address: SMART_ESCROW_ADDRESS,
              abi: ONCHAIN_ESCROW_READ_ABI,
              functionName: "orders",
              args: [BigInt(id)],
            });

            const onChainBuyer = (
              escrowInfo?.buyer ??
              (Array.isArray(escrowInfo) ? escrowInfo[1] : "") ??
              ""
            ).toLowerCase();

            const onChainSeller =
              escrowInfo?.seller ??
              (Array.isArray(escrowInfo) ? escrowInfo[2] : "");

            const receiptTokenId = Number(
              escrowInfo?.receiptTokenId ??
                (Array.isArray(escrowInfo) ? escrowInfo[8] : id)
            );

            // Cek apakah user adalah Buyer asli atau pemegang NFT-Resi saat ini
            let holdsReceiptNft = false;
            if (receiptTokenId > 0) {
              try {
                const nftOwner = await publicClient.readContract({
                  address: ESCROW_NFT_ADDRESS,
                  abi: ERC721_OWNER_ABI,
                  functionName: "ownerOf",
                  args: [BigInt(receiptTokenId)],
                });
                if (
                  typeof nftOwner === "string" &&
                  nftOwner.toLowerCase() === normalizedUser
                ) {
                  holdsReceiptNft = true;
                }
              } catch {
                // Token belum dicetak atau sudah berubah status
              }
            }

            if (onChainBuyer === normalizedUser || holdsReceiptNft) {
              seenEscrowIds.add(id);

              const usdAmountCents = Number(
                escrowInfo?.usdAmountCents ??
                  (Array.isArray(escrowInfo) ? escrowInfo[3] : 0)
              );
              const warrantyDuration = Number(
                escrowInfo?.warrantyDuration ??
                  (Array.isArray(escrowInfo) ? escrowInfo[6] : 0)
              );
              const deliveredAt = Number(
                escrowInfo?.deliveredAt ??
                  (Array.isArray(escrowInfo) ? escrowInfo[7] : 0)
              );
              const courier =
                escrowInfo?.courier ??
                (Array.isArray(escrowInfo) ? escrowInfo[9] : "-");
              const awb =
                escrowInfo?.awb ??
                (Array.isArray(escrowInfo) ? escrowInfo[10] : "");
              const statusCode = Number(
                escrowInfo?.status ??
                  (Array.isArray(escrowInfo) ? escrowInfo[12] : 0)
              );

              // Cocokkan dengan data order di database bila sudah tersinkron
              const matchedDb = dbOrders.find(
                (d) => Number(d.escrowId) === id
              );

              const warrantyExpiry =
                deliveredAt > 0 && warrantyDuration > 0
                  ? deliveredAt + warrantyDuration
                  : null;

              verifiedOrders.push({
                id: matchedDb?.id || `onchain-${id}`,
                escrowId: id,
                receiptTokenId,
                itemName: matchedDb?.itemName || `Pesanan Escrow #${id}`,
                usdAmountCents,
                courier: courier || matchedDb?.courier || "-",
                awb: awb || matchedDb?.awb || "",
                status:
                  ONCHAIN_STATUS_LABELS[statusCode] ||
                  matchedDb?.status ||
                  "LOCKED",
                merchant: matchedDb?.merchant || {
                  name: onChainSeller
                    ? `${onChainSeller.slice(0, 6)}...${onChainSeller.slice(-4)}`
                    : "-",
                  walletAddress: onChainSeller,
                },
                hasReceiptNft: holdsReceiptNft,
                warrantyDuration,
                warrantyExpiry,
                onChainState: statusCode,
              });
            }
          }
        } catch (chainErr) {
          console.error("Gagal membaca data on-chain SmartEscrow:", chainErr);
        }
      }

      // 2. Sertakan order dari database yang belum memiliki escrowId on-chain (misal masih PENDING)
      for (const order of dbOrders) {
        if (order.escrowId !== null && seenEscrowIds.has(Number(order.escrowId))) {
          continue;
        }
        const dbBuyer = (
          order.buyerWallet ||
          order.buyerAddress ||
          order.buyer ||
          ""
        ).toLowerCase();

        if (dbBuyer && dbBuyer === normalizedUser) {
          verifiedOrders.push({
            id: order.id,
            escrowId: order.escrowId ?? null,
            receiptTokenId: order.escrowId ?? null,
            itemName: order.itemName,
            usdAmountCents: Number(order.usdAmountCents || 0),
            courier: order.courier || "-",
            awb: order.awb || "",
            status: order.status || "PENDING",
            merchant: order.merchant,
            hasReceiptNft: false,
            warrantyDuration: 0,
            warrantyExpiry: null,
            onChainState: null,
          });
        }
      }

      // Urutkan dari transaksi terbaru
      verifiedOrders.sort((a, b) => (b.escrowId || 0) - (a.escrowId || 0));
      setMyOrders(verifiedOrders);
    } finally {
      setLoading(false);
    }
  }, [isConnected, address, publicClient]);

  useEffect(() => {
    loadMyOrders();
  }, [loadMyOrders, isSuccess]);

  const handleFinalizeOrder = (escrowId: number) => {
    writeContract({
      address: SMART_ESCROW_ADDRESS,
      abi: SMART_ESCROW_ABI,
      functionName: "finalizeOrder",
      args: [BigInt(escrowId)],
    });
  };

  const handleClaimWarranty = (escrowId: number, orderId: string) => {
    const reason = disputeReason[orderId]?.trim();
    if (!reason) {
      alert("Tuliskan alasan klaim garansi / kerusakan barang terlebih dahulu.");
      return;
    }

    writeContract({
      address: SMART_ESCROW_ADDRESS,
      abi: SMART_ESCROW_ABI,
      functionName: "raiseDispute",
      args: [BigInt(escrowId), reason],
    });
  };

  const handlePreviewNft = async (tokenId: number) => {
    if (!publicClient) return;
    try {
      setActiveNftId(tokenId);
      setNftImage(null);
      setNftMeta(null);

      const uri = await publicClient.readContract({
        address: ESCROW_NFT_ADDRESS,
        abi: ESCROW_NFT_ABI,
        functionName: "tokenURI",
        args: [BigInt(tokenId)],
      });

      const base64Json = uri.replace("data:application/json;base64,", "");
      const decoded = JSON.parse(atob(base64Json));
      setNftMeta(decoded);
      setNftImage(decoded.image);
    } catch (err) {
      console.error("Gagal memuat sertifikat NFT-Resi:", err);
      alert("Sertifikat NFT-Resi belum tercetak atau metadata belum tersedia di kontrak.");
      setActiveNftId(null);
    }
  };

  const formatRemainingWarranty = (order: EnrichedBuyerOrder) => {
    if (!order.warrantyExpiry || order.warrantyExpiry === 0) {
      if (order.warrantyDuration > 0) {
        const days = Math.floor(order.warrantyDuration / 86400);
        return days > 0
          ? `Siap (${days} hari setelah tiba)`
          : `Siap (${Math.floor(order.warrantyDuration / 60)} menit setelah tiba)`;
      }
      return "Proteksi Escrow Aktif";
    }
    const diff = order.warrantyExpiry - nowSec;
    if (diff <= 0) return "Masa Garansi Berakhir";
    const hours = Math.floor(diff / 3600);
    const mins = Math.floor((diff % 3600) / 60);
    if (hours >= 24) {
      const days = Math.floor(hours / 24);
      const remHours = hours % 24;
      return `Aktif (${days} hari ${remHours} jam tersisa)`;
    }
    return `Aktif (${hours} jam ${mins} menit tersisa)`;
  };

  const nftOwnedCount = myOrders.filter((o) => o.hasReceiptNft).length;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D6CEC2] pb-6">
        <div>
          <span className="text-xs font-mono uppercase tracking-wider text-[#3D5A45] font-semibold">
            Workspace Pembeli Terproteksi
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#1C1917] mt-1">
            Pesanan, NFT-Resi &amp; Klaim Garansi
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Kepemilikan NFT-Resi dideteksi langsung dari dompet Anda untuk pelacakan paket dan pengajuan klaim.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          {isConnected && address && (
            <span className="px-3.5 py-2 rounded-xl bg-[#E6EFE8] border border-[#3D5A45] text-xs font-mono text-[#243B2B]">
              NFT-Resi Dimiliki: <strong>{nftOwnedCount}</strong>
            </span>
          )}
          <button
            onClick={loadMyOrders}
            disabled={!isConnected || loading}
            className="retro-btn-secondary px-4 py-2 rounded-xl text-xs font-mono font-semibold disabled:opacity-50 cursor-pointer"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Kotak Bayar Tagihan via Order ID (Muncul jika wallet sudah terhubung) */}
      {isConnected && (
        <div className="retro-card-soft p-4 sm:p-5 bg-[#EFE9DD]/70 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="text-xs">
            <span className="font-mono font-bold text-[#1C1917] block">
              PUNYA KODE TAGIHAN / ORDER ID DARI PENJUAL?
            </span>
            <span className="text-[#57534E]">
              Masukkan Order ID untuk membuka pop-up kasir pembayaran escrow.
            </span>
          </div>
          <div className="flex gap-2">
            <input
              className="px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-xs font-mono w-full sm:w-64"
              placeholder="Tempel Order ID di sini..."
              value={quickOrderId}
              onChange={(e) => setQuickOrderId(e.target.value)}
            />
            <a
              href={quickOrderId.trim() ? `/checkout?orderId=${quickOrderId.trim()}` : "#"}
              onClick={(e) => {
                if (!quickOrderId.trim()) e.preventDefault();
              }}
              className="retro-btn-primary px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center"
            >
              Buka Kasir &rarr;
            </a>
          </div>
        </div>
      )}

      {/* Notifikasi Transaksi On-Chain */}
      {txError && (
        <div className="p-4 rounded-xl bg-[#FBEAE5] border border-[#C2593F] text-xs font-mono text-[#8E321B] break-words">
          <strong>Transaksi Gagal:</strong> {txError.message.split("\n")[0]}
        </div>
      )}

      {isSuccess && (
        <div className="p-4 rounded-xl bg-[#E6EFE8] border border-[#3D5A45] text-xs font-mono text-[#243B2B]">
          <strong>Transaksi On-Chain Berhasil!</strong> Status garansi dan dana escrow telah diperbarui di blockchain Sepolia.
        </div>
      )}

      {/* Modal Sertifikat NFT-Resi */}
      {activeNftId !== null && (
        <div className="fixed inset-0 z-50 bg-[#1C1917]/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="retro-card p-6 bg-[#FFFDF9] max-w-md w-full space-y-4">
            <div className="flex items-center justify-between border-b border-[#D6CEC2] pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#3D5A45] font-semibold">
                  On-Chain Proof of Purchase
                </span>
                <h3 className="font-serif text-lg font-bold text-[#1C1917]">
                  {nftMeta?.name || `NFT-Resi #${activeNftId}`}
                </h3>
              </div>
              <button
                onClick={() => {
                  setActiveNftId(null);
                  setNftImage(null);
                  setNftMeta(null);
                }}
                className="text-xs font-mono px-2.5 py-1 rounded-lg bg-[#EFE9DD] border border-[#D6CEC2] hover:border-[#292524] cursor-pointer"
              >
                Tutup &#10005;
              </button>
            </div>

            {nftImage ? (
              <div className="space-y-3">
                <div className="rounded-xl overflow-hidden border border-[#292524] bg-[#F6F2EA] p-2">
                  <img
                    src={nftImage}
                    alt={`NFT-Resi #${activeNftId}`}
                    className="w-full h-auto rounded-lg"
                  />
                </div>
                {nftMeta?.description && (
                  <p className="text-xs text-[#57534E] leading-relaxed">
                    {nftMeta.description}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs font-mono text-center py-10 text-[#78716C]">
                Membaca sertifikat NFT-Resi dari blockchain Sepolia...
              </p>
            )}
          </div>
        </div>
      )}

      {/* Gate: Wajib Connect Wallet */}
      {!isConnected ? (
        <div className="retro-card p-10 text-center max-w-lg mx-auto space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#EFE9DD] border border-[#292524] flex items-center justify-center font-serif font-bold text-xl text-[#1C1917]">
            &#128274;
          </div>
          <h2 className="font-serif text-2xl font-bold text-[#1C1917]">
            Dompet Pembeli Belum Terhubung
          </h2>
          <p className="text-sm text-[#57534E] leading-relaxed">
            Hubungkan dompet Web3 Anda untuk memindai kepemilikan <strong>NFT-Resi</strong>, melacak pengiriman, atau mengajukan klaim garansi atas pembelian Anda.
          </p>
          <button
            onClick={() => connect({ connector: injected() })}
            className="retro-btn-primary px-6 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
          >
            Connect Wallet Pembeli
          </button>
        </div>
      ) : loading ? (
        <p className="text-sm font-mono text-[#78716C] text-center py-12">
          Memindai kepemilikan NFT-Resi &amp; pesanan Anda di Sepolia...
        </p>
      ) : myOrders.length === 0 ? (
        <div className="retro-card p-8 text-center space-y-3">
          <p className="text-sm font-medium text-[#1C1917]">
            Tidak ditemukan NFT-Resi atau pesanan untuk wallet{" "}
            <span className="font-mono">
              {address?.slice(0, 6)}...{address?.slice(-4)}
            </span>
          </p>
          <p className="text-xs text-[#57534E]">
            Pastikan Anda memakai akun MetaMask yang sama saat membayar tagihan checkout.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {myOrders.map((o) => {
            const hasEscrow = o.escrowId !== null && o.escrowId !== undefined;
            const tokenIdToView = o.receiptTokenId ?? o.escrowId ?? 0;
            const isCompleted = o.status === "COMPLETED";
            const isDisputed = o.status === "DISPUTED";
            const isDelivered = o.onChainState === 3 || o.status === "DELIVERED";
            const isWarrantyExpired =
              o.warrantyExpiry !== null &&
              o.warrantyExpiry > 0 &&
              nowSec > o.warrantyExpiry;

            const canClaimWarranty =
              hasEscrow && isDelivered && !isCompleted && !isDisputed && !isWarrantyExpired;

            return (
              <div key={o.id} className="retro-card p-6 flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  {/* Badge NFT-Resi & Status */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {o.hasReceiptNft || tokenIdToView > 0 ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-[#E6EFE8] border border-[#3D5A45] text-[#243B2B] font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#3D5A45]" />
                        NFT-Resi #{tokenIdToView}
                      </span>
                    ) : (
                      <span className="text-xs font-mono text-[#78716C]">
                        Order #{o.id.slice(0, 8)}
                      </span>
                    )}

                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-[#EFE9DD] border border-[#D6CEC2] font-semibold text-[#1C1917]">
                      {o.status}
                    </span>
                  </div>

                  <div>
                    <h2 className="font-serif text-xl font-bold text-[#1C1917]">{o.itemName}</h2>
                    <p className="text-xs text-[#57534E] mt-0.5">
                      Penjual: <span className="font-medium">{o.merchant?.name || "-"}</span>
                    </p>
                  </div>

                  {/* Detail Transaksi & Masa Garansi */}
                  <div className="p-3.5 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] space-y-2 text-xs font-mono">
                    <div className="flex justify-between">
                      <span className="text-[#78716C]">Nilai Escrow</span>
                      <span className="font-bold text-[#1C1917]">
                        ${(o.usdAmountCents / 100).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#78716C]">Kurir &amp; Resi AWB</span>
                      <span className="text-[#B47B38] font-semibold">
                        {o.courier} &bull; {o.awb || "Belum Terbit"}
                      </span>
                    </div>
                    {hasEscrow && (
                      <div className="flex justify-between border-t border-dashed border-[#D6CEC2] pt-1.5">
                        <span className="text-[#78716C]">Perlindungan Garansi</span>
                        <span
                          className={
                            isCompleted || isWarrantyExpired
                              ? "text-[#78716C]"
                              : "text-[#3D5A45] font-semibold"
                          }
                        >
                          {isCompleted
                            ? "Selesai (Dana Cair)"
                            : isDisputed
                            ? "Dalam Proses Klaim"
                            : formatRemainingWarranty(o)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Tombol Aksi Buyer */}
                {hasEscrow ? (
                  <div className="space-y-3 pt-2 border-t border-[#E7E0D4]">
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => handlePreviewNft(tokenIdToView)}
                        className="retro-btn-secondary flex-1 py-2 px-3 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        Lihat Sertifikat NFT
                      </button>

                      <button
                        disabled={
                          !isConnected ||
                          isPending ||
                          isConfirming ||
                          isCompleted ||
                          isDisputed ||
                          !isDelivered
                        }
                        onClick={() => handleFinalizeOrder(Number(o.escrowId))}
                        className="retro-btn-primary flex-1 py-2 px-3 rounded-xl text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {isPending || isConfirming
                          ? "Memproses..."
                          : isCompleted
                          ? "Dana Sudah Cair"
                          : !isDelivered
                          ? "Menunggu Paket Tiba"
                          : "Konfirmasi Diterima"}
                      </button>
                    </div>

                    {/* Tombol & Form Klaim Garansi */}
                    {canClaimWarranty && (
                      <div className="space-y-2">
                        {!openClaimBox[o.id] ? (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenClaimBox({ ...openClaimBox, [o.id]: true })
                            }
                            className="w-full py-2 px-3 rounded-xl border border-[#C2593F] text-[#C2593F] hover:bg-[#FBEAE5] text-xs font-mono font-semibold cursor-pointer transition-colors"
                          >
                            Ajukan Klaim Garansi / Komplain Barang
                          </button>
                        ) : (
                          <div className="p-3 rounded-xl bg-[#FBEAE5]/60 border border-[#C2593F] space-y-2">
                            <label className="block text-[11px] font-mono font-semibold text-[#8E321B]">
                              Detail Kerusakan / Alasan Klaim Garansi:
                            </label>
                            <input
                              className="w-full px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#D6CEC2] text-xs"
                              placeholder="Contoh: Layar retak saat dibuka / barang tidak menyala..."
                              value={disputeReason[o.id] || ""}
                              onChange={(e) =>
                                setDisputeReason({
                                  ...disputeReason,
                                  [o.id]: e.target.value,
                                })
                              }
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenClaimBox({ ...openClaimBox, [o.id]: false })
                                }
                                className="px-3 py-1.5 rounded-lg bg-[#EFE9DD] text-xs font-mono text-[#57534E] cursor-pointer"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                disabled={!isConnected || isPending || isConfirming}
                                onClick={() =>
                                  handleClaimWarranty(Number(o.escrowId), o.id)
                                }
                                className="flex-1 py-1.5 px-3 rounded-lg bg-[#C2593F] text-[#FFFDF9] text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {isPending || isConfirming
                                  ? "Mengirim Klaim..."
                                  : "Kirim Klaim On-Chain"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <a
                    href={`/checkout?orderId=${o.id}`}
                    className="retro-btn-primary block text-center py-2.5 rounded-xl text-xs font-semibold"
                  >
                    Lanjutkan ke Pembayaran &rarr;
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}