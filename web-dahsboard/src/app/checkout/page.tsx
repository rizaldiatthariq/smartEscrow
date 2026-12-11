"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAccount, useConnect, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { injected } from "wagmi/connectors";
import { formatEther } from "viem";
import { SMART_ESCROW_ADDRESS, SMART_ESCROW_ABI } from "@/config/contracts";
import { fetchOrderById, fetchOrders } from "@/services/gatewayApi";

function CheckoutContent() {
  const searchParams = useSearchParams();
  const queryOrderId = searchParams.get("orderId");

  const { address, isConnected } = useAccount();
  const { connect } = useConnect();

  const [order, setOrder] = useState<any>(null);
  const [feePayer, setFeePayer] = useState<number>(0); // 0: Seller, 1: Buyer, 2: Split 50/50

  useEffect(() => {
    async function load() {
      if (queryOrderId) {
        const res = await fetchOrderById(queryOrderId);
        if (res.success) setOrder(res.data);
      } else {
        const all = await fetchOrders();
        const pending = all.data?.find((o: any) => o.status === "PENDING_PAYMENT") || all.data?.[0];
        if (pending) setOrder(pending);
      }
    }
    load();
  }, [queryOrderId]);

  const { data: ethNeeded } = useReadContract({
    address: SMART_ESCROW_ADDRESS,
    abi: SMART_ESCROW_ABI,
    functionName: "calculateEthAmount",
    args: order ? [BigInt(order.usdAmountCents)] : undefined,
    query: { enabled: Boolean(order) },
  });

  const { data: hash, writeContract, isPending } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  const handlePay = () => {
    if (!order || !ethNeeded) return;
    // Tambahkan sedikit buffer 1% untuk slippage oracle (kelebihan dikembalikan otomatis oleh kontrak)
    const valueWithBuffer = (ethNeeded * 101n) / 100n;

    writeContract({
      address: SMART_ESCROW_ADDRESS,
      abi: SMART_ESCROW_ABI,
      functionName: "createEscrow",
      args: [
        order.merchant.walletAddress as `0x${string}`,
        BigInt(order.usdAmountCents),
        feePayer,
        order.courier,
      ],
      value: valueWithBuffer,
    });
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-8 flex items-center justify-center">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-xl font-bold text-sky-400">Web3 Escrow Checkout</h1>
          {!isConnected ? (
            <button
              onClick={() => connect({ connector: injected() })}
              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold"
            >
              Connect Wallet
            </button>
          ) : (
            <span className="text-xs font-mono text-emerald-400">
              {address?.slice(0, 6)}...{address?.slice(-4)}
            </span>
          )}
        </div>

        {!order ? (
          <p className="text-sm text-slate-400">Belum ada order PENDING_PAYMENT. Buat invoice dulu di halaman Seller.</p>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="p-4 rounded-xl bg-slate-800/60 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Merchant</span>
                <span className="font-medium">{order.merchant?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Produk</span>
                <span className="font-medium">{order.itemName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Kurir</span>
                <span className="font-mono text-amber-400">{order.courier}</span>
              </div>
              <div className="flex justify-between border-t border-slate-700 pt-2">
                <span className="text-slate-400">Tagihan USD</span>
                <span className="font-bold">${(order.usdAmountCents / 100).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Estimasi ETH (Oracle)</span>
                <span className="font-mono text-sky-400">
                  {ethNeeded ? `${Number(formatEther(ethNeeded)).toFixed(6)} ETH` : "Menghitung..."}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Penanggung Biaya Platform (Fee Payer)</label>
              <select
                className="w-full p-2.5 rounded-lg bg-slate-800 border border-slate-700"
                value={feePayer}
                onChange={(e) => setFeePayer(Number(e.target.value))}
              >
                <option value={0}>Seller Menanggung Penuh (0% ekstra)</option>
                <option value={1}>Buyer Menanggung Penuh</option>
                <option value={2}>Bagi Rata 50% / 50%</option>
              </select>
            </div>

            <button
              disabled={!isConnected || isPending || isConfirming || !ethNeeded}
              onClick={handlePay}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-semibold"
            >
              {isPending ? "Konfirmasi di Wallet..." : isConfirming ? "Memproses On-Chain..." : "Pay with SmartEscrow"}
            </button>

            {isSuccess && (
              <div className="p-3 rounded-lg bg-emerald-950 border border-emerald-600 text-xs text-emerald-300 space-y-1">
                <p className="font-semibold">Pembayaran Berhasil Terkunci!</p>
                <p>Payment Gateway otomatis menerbitkan nomor resi AWB ke kontrak.</p>
                <a href="/buyer" className="underline font-semibold block pt-1">
                  Lihat Status &amp; NFT Resi di Halaman Buyer &rarr;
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
    <Suspense fallback={<div className="p-8 text-slate-400">Memuat checkout...</div>}>
      <CheckoutContent />
    </Suspense>
  );
}