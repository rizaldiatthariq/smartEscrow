"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  useAccount,
  useConnect,
  useDisconnect,
  useChainId,
  usePublicClient,
  useReadContract,
  useWriteContract,
  useWaitForTransactionReceipt,
} from "wagmi";
import { injected } from "wagmi/connectors";
import { formatEther } from "viem";
import {
  SMART_ESCROW_ADDRESS,
  SMART_ESCROW_ABI,
  ESCROW_NFT_ADDRESS,
} from "@/config/contracts";
import { fetchOrderById, fetchOrders } from "@/services/gatewayApi";
import { evaluateSellerBadge, SellerBadgeInfo } from "@/utils/sellerBadge";

const SELLER_BADGE_NFT_ADDRESS = (process.env.NEXT_PUBLIC_SELLER_BADGE_NFT_ADDRESS ||
  ESCROW_NFT_ADDRESS) as `0x${string}`;

const ERC721_BALANCE_ABI = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

function CheckoutModalContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryOrderId = searchParams.get("orderId");

  const { address, isConnected } = useAccount();
  const { connect } = useConnect();
  const { disconnect } = useDisconnect();
  const chainId = useChainId();
  const publicClient = usePublicClient();

  const [order, setOrder] = useState<any>(null);
  const [sellerBadge, setSellerBadge] = useState<SellerBadgeInfo | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [feePayer, setFeePayer] = useState<number>(0);

  // Ambil detail order & evaluasi badge penjual dari alamat dompetnya
  useEffect(() => {
    async function load() {
      if (!isConnected || !address) {
        setOrder(null);
        setSellerBadge(null);
        return;
      }

      if (!queryOrderId) {
        setOrder(null);
        setOrderError("Tautan pembayaran tidak valid atau Order ID tidak disertakan.");
        return;
      }

      setLoadingOrder(true);
      setOrderError(null);
      try {
        const res = await fetchOrderById(queryOrderId);
        if (!res.success || !res.data) {
          setOrderError(res.error || "Tagihan tidak ditemukan atau sudah kedaluwarsa.");
          return;
        }

        const currentOrder = res.data;
        setOrder(currentOrder);

        // Evaluasi Reputasi & Kepemilikan NFT dari alamat wallet Seller
        const merchantWallet = currentOrder.merchant?.walletAddress as
          | `0x${string}`
          | undefined;

        if (merchantWallet) {
          let nftBalance = 0;
          let completedOrders = 0;
          let disputedOrders = 0;

          // 1. Baca saldo NFT Badge pada wallet Seller dari blockchain Sepolia
          if (publicClient) {
            try {
              const rawBal = await publicClient.readContract({
                address: SELLER_BADGE_NFT_ADDRESS,
                abi: ERC721_BALANCE_ABI,
                functionName: "balanceOf",
                args: [merchantWallet],
              });
              nftBalance = Number(rawBal ?? 0);
            } catch {
              nftBalance = 0;
            }
          }

          // 2. Hitung statistik penyelesaian transaksi milik wallet Seller
          try {
            const allRes = await fetchOrders();
            if (allRes.success && Array.isArray(allRes.data)) {
              const normalizedMerchant = merchantWallet.toLowerCase();
              const merchantOrders = allRes.data.filter(
                (o: any) =>
                  o.merchant?.walletAddress?.toLowerCase() === normalizedMerchant
              );
              completedOrders = merchantOrders.filter(
                (o: any) => o.status === "COMPLETED"
              ).length;
              disputedOrders = merchantOrders.filter(
                (o: any) => o.status === "DISPUTED"
              ).length;
            }
          } catch {
            // Gunakan default 0 jika statistik gagal dimuat
          }

          setSellerBadge(
            evaluateSellerBadge({
              completedOrders,
              disputedOrders,
              nftBalance,
            })
          );
        }
      } catch {
        setOrderError("Gagal memuat informasi tagihan dari server gateway.");
      } finally {
        setLoadingOrder(false);
      }
    }

    load();
  }, [isConnected, address, queryOrderId, publicClient]);

  const sellerAddress = order?.merchant?.walletAddress as `0x${string}` | undefined;
  const isSelfPurchase =
    Boolean(address && sellerAddress) &&
    address!.toLowerCase() === sellerAddress!.toLowerCase();

  const { data: quoteData, error: quoteError } = useReadContract({
    address: SMART_ESCROW_ADDRESS,
    abi: SMART_ESCROW_ABI,
    functionName: "getDepositQuote",
    args:
      order && sellerAddress
        ? [sellerAddress, BigInt(order.usdAmountCents), feePayer]
        : undefined,
    query: { enabled: Boolean(isConnected && order && sellerAddress) },
  });

  const baseEthWei = quoteData?.[0];
  const bufferEthWei = quoteData?.[1];
  const feeEthWei = quoteData?.[2];
  const totalBuyerWei = quoteData?.[3];

  const { data: hash, writeContract, isPending, error: writeError } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  const handlePay = () => {
    if (!order || !sellerAddress || !totalBuyerWei || isSelfPurchase) return;

    const warrantySeconds = BigInt(order.warrantyDuration ?? 86400);

    writeContract({
      address: SMART_ESCROW_ADDRESS,
      abi: SMART_ESCROW_ABI,
      functionName: "deposit",
      args: [
        sellerAddress,
        BigInt(order.usdAmountCents),
        order.courier || "JNE",
        warrantySeconds,
        feePayer,
      ],
      value: totalBuyerWei,
    });
  };

  const isSepolia = chainId === 11155111;

  return (
    <div className="fixed inset-0 z-50 bg-[#1C1917]/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      {/* Pop-up Card */}
      <div className="retro-card w-full max-w-md bg-[#FFFDF9] p-6 sm:p-7 space-y-5 my-auto relative">
        {/* Top Bar Pop-Up */}
        <div className="flex items-start justify-between border-b border-dashed border-[#D6CEC2] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#C2593F] border-[1.5px] border-[#292524] shadow-[2px_2px_0px_#292524] flex items-center justify-center text-[#FFFDF9] font-serif font-bold text-sm">
              S
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#C2593F] font-semibold block">
                SmartEscrow Checkout
              </span>
              <h1 className="font-serif text-xl font-bold text-[#1C1917] leading-tight">
                Kuitansi Pembayaran
              </h1>
            </div>
          </div>

          <button
            onClick={() => router.push("/")}
            title="Batalkan & kembali ke portal"
            className="w-8 h-8 rounded-lg bg-[#EFE9DD] border border-[#D6CEC2] hover:border-[#292524] flex items-center justify-center text-xs font-mono text-[#1C1917] cursor-pointer"
          >
            &#10005;
          </button>
        </div>

        {/* Status Bar Wallet */}
        {isConnected && address && (
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] text-xs font-mono">
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  isSepolia ? "bg-[#3D5A45]" : "bg-[#C2593F]"
                }`}
              />
              <span className="text-[#1C1917]">
                {address.slice(0, 6)}...{address.slice(-4)}
              </span>
              <span className="text-[10px] text-[#78716C]">
                ({isSepolia ? "Sepolia" : "Ganti ke Sepolia"})
              </span>
            </div>
            <button
              onClick={() => disconnect()}
              className="text-[11px] text-[#C2593F] hover:underline cursor-pointer"
            >
              Ganti Akun
            </button>
          </div>
        )}

        {/* Gate 1: Wajib Connect Wallet */}
        {!isConnected ? (
          <div className="py-6 px-3 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-xl bg-[#EFE9DD] border border-[#292524] flex items-center justify-center font-serif font-bold text-xl text-[#1C1917]">
              &#128274;
            </div>
            <div className="space-y-1.5">
              <h2 className="font-serif text-lg font-bold text-[#1C1917]">
                Hubungkan Dompet untuk Membayar
              </h2>
              <p className="text-xs text-[#57534E] leading-relaxed">
                Rincian tagihan, lencana reputasi penjual, dan penguncian dana escrow hanya dibuka setelah dompet Web3 Anda terhubung.
              </p>
            </div>
            <button
              onClick={() => connect({ connector: injected() })}
              className="retro-btn-primary w-full py-3 rounded-xl text-sm font-semibold cursor-pointer"
            >
              Connect Wallet Pembeli
            </button>
          </div>
        ) : loadingOrder ? (
          <p className="text-xs font-mono text-[#78716C] text-center py-10">
            Memverifikasi tagihan &amp; reputasi NFT penjual...
          </p>
        ) : orderError || !order ? (
          <div className="p-4 rounded-xl bg-[#FBEAE5] border border-[#C2593F] text-center space-y-2">
            <p className="text-xs font-mono text-[#8E321B]">
              {orderError || "Tagihan tidak ditemukan."}
            </p>
            <p className="text-[11px] text-[#57534E]">
              Pastikan Anda membuka tautan checkout lengkap yang diberikan oleh penjual.
            </p>
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            {/* Kartu Profil & Lencana Reputasi Seller di Invoice */}
            <div className="p-4 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-mono uppercase text-[#78716C] block">
                    Merchant Terdaftar
                  </span>
                  <span className="font-serif font-bold text-base text-[#1C1917]">
                    {order.merchant?.name}
                  </span>
                  {sellerAddress && (
                    <span className="block font-mono text-[10px] text-[#78716C]">
                      {sellerAddress.slice(0, 8)}...{sellerAddress.slice(-6)}
                    </span>
                  )}
                </div>

                {sellerBadge && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border font-semibold ${sellerBadge.badgeStyle}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${sellerBadge.dotColor}`} />
                    {sellerBadge.tierName}
                  </span>
                )}
              </div>

              {/* Indikator Rekam Jejak & NFT Wallet Seller */}
              {sellerBadge && (
                <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E7E0D4] text-[11px] font-mono text-[#57534E]">
                  <span>
                    Sukses: <strong className="text-[#1C1917]">{sellerBadge.completedOrders}</strong> ({sellerBadge.successRate}%)
                  </span>
                  <span>
                    Sengketa: <strong className="text-[#1C1917]">{sellerBadge.disputedOrders}</strong>
                  </span>
                  <span>
                    NFT Badge: <strong className="text-[#3D5A45]">{sellerBadge.nftBalance > 0 ? `${sellerBadge.nftBalance} NFT` : "0"}</strong>
                  </span>
                </div>
              )}

              <div className="border-t border-dashed border-[#D6CEC2] pt-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#78716C]">Produk</span>
                  <span className="font-medium text-[#1C1917]">{order.itemName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#78716C]">Kurir</span>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#FFFDF9] border border-[#D6CEC2]">
                    {order.courier}
                  </span>
                </div>
                <div className="flex justify-between items-baseline pt-1">
                  <span className="text-[#57534E] font-medium">Tagihan USD</span>
                  <span className="font-serif text-lg font-bold text-[#1C1917]">
                    ${(order.usdAmountCents / 100).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            {/* Peringatan jika pembeli memakai wallet yang sama dengan penjual */}
            {isSelfPurchase && (
              <div className="p-3 rounded-xl bg-[#FBEAE5] border border-[#C2593F] text-xs font-mono text-[#8E321B]">
                Akun wallet ini terdaftar sebagai Merchant/Penjual produk ini. Silakan ganti ke akun wallet Pembeli di MetaMask.
              </div>
            )}

            {/* Pemilih Skema Fee */}
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#57534E]">
                Penanggung Biaya Platform
              </label>
              <select
                className="w-full px-3 py-2 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-xs"
                value={feePayer}
                onChange={(e) => setFeePayer(Number(e.target.value))}
              >
                <option value={0}>Seller Menanggung Penuh (0% ekstra)</option>
                <option value={1}>Buyer Menanggung Penuh</option>
                <option value={2}>Bagi Rata 50% Seller / 50% Buyer</option>
              </select>
            </div>

            {/* Kalkulasi On-Chain */}
            <div className="p-3.5 rounded-xl bg-[#EFE9DD]/70 border border-[#D6CEC2] space-y-1.5 text-xs font-mono">
              <div className="flex justify-between text-[#57534E]">
                <span>Harga Pokok ETH</span>
                <span>
                  {baseEthWei !== undefined
                    ? `${Number(formatEther(baseEthWei)).toFixed(6)} ETH`
                    : "Menghitung..."}
                </span>
              </div>
              <div className="flex justify-between text-[#57534E]">
                <span>Buffer Volatilitas</span>
                <span>
                  {bufferEthWei !== undefined
                    ? `${Number(formatEther(bufferEthWei)).toFixed(6)} ETH`
                    : "-"}
                </span>
              </div>
              <div className="flex justify-between text-[#57534E]">
                <span>Biaya Platform</span>
                <span>
                  {feeEthWei !== undefined
                    ? `${Number(formatEther(feeEthWei)).toFixed(6)} ETH`
                    : "-"}
                </span>
              </div>
              <div className="border-t border-[#D6CEC2] pt-1.5 flex justify-between text-sm font-bold text-[#1C1917]">
                <span>Total Deposit</span>
                <span className="text-[#C2593F]">
                  {totalBuyerWei !== undefined
                    ? `${Number(formatEther(totalBuyerWei)).toFixed(6)} ETH`
                    : "Menghitung..."}
                </span>
              </div>
            </div>

            {/* Error Kontrak */}
            {(quoteError || writeError) && (
              <div className="p-3 rounded-xl bg-[#FBEAE5] border border-[#C2593F] text-xs text-[#8E321B] font-mono break-words">
                <strong>Kendala Kontrak:</strong>{" "}
                {(quoteError || writeError)?.message?.split("\n")[0]}
              </div>
            )}

            {/* Tombol Bayar */}
            <button
              disabled={
                !isConnected ||
                !isSepolia ||
                isSelfPurchase ||
                isPending ||
                isConfirming ||
                !totalBuyerWei ||
                order.status !== "PENDING_PAYMENT"
              }
              onClick={handlePay}
              className="retro-btn-primary w-full py-3 rounded-xl font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {order.status !== "PENDING_PAYMENT"
                ? `Tagihan Sudah ${order.status}`
                : !isSepolia
                ? "Pindahkan Jaringan ke Sepolia"
                : isPending
                ? "Konfirmasi di Wallet..."
                : isConfirming
                ? "Mengunci Dana On-Chain..."
                : "Bayar & Kunci di Escrow"}
            </button>

            {isSuccess && (
              <div className="p-3.5 rounded-xl bg-[#E6EFE8] border border-[#3D5A45] text-xs text-[#243B2B] space-y-1">
                <p className="font-bold">Pembayaran Berhasil Terkunci!</p>
                <p>Resi pengiriman (AWB) dan NFT Warranty sedang diproses ke wallet Anda.</p>
                <a
                  href="/buyer"
                  className="inline-block font-mono font-semibold underline pt-1 text-[#2F4F38]"
                >
                  Lihat Status &amp; NFT Warranty Saya &rarr;
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 bg-[#1C1917]/45 flex items-center justify-center font-mono text-xs text-[#FFFDF9]">
          Memuat kasir checkout...
        </div>
      }
    >
      <CheckoutModalContent />
    </Suspense>
  );
}