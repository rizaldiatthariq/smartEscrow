"use client";

import { useState, useEffect } from "react";
import { useWriteContract, usePublicClient } from "wagmi";
import { SMART_ESCROW_ADDRESS, SMART_ESCROW_ABI, ESCROW_NFT_ADDRESS, ESCROW_NFT_ABI } from "@/config/contracts";
import { fetchOrders } from "@/services/gatewayApi";

export default function BuyerPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [nftImage, setNftImage] = useState<string | null>(null);
  const [selectedTokenId, setSelectedTokenId] = useState<number | null>(null);

  const publicClient = usePublicClient();
  const { writeContract } = useWriteContract();

  const loadOrders = async () => {
    const res = await fetchOrders();
    if (res.success) setOrders(res.data);
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleConfirmDelivery = (escrowId: number) => {
    writeContract({
      address: SMART_ESCROW_ADDRESS,
      abi: SMART_ESCROW_ABI,
      functionName: "confirmDelivery",
      args: [BigInt(escrowId)],
    });
  };

  const handleRaiseDispute = (escrowId: number) => {
    writeContract({
      address: SMART_ESCROW_ADDRESS,
      abi: SMART_ESCROW_ABI,
      functionName: "raiseDispute",
      args: [BigInt(escrowId)],
    });
  };

  const handlePreviewNft = async (escrowId: number) => {
    if (!publicClient) return;
    try {
      const uri = await publicClient.readContract({
        address: ESCROW_NFT_ADDRESS,
        abi: ESCROW_NFT_ABI,
        functionName: "tokenURI",
        args: [BigInt(escrowId)],
      });
      const base64Json = uri.replace("data:application/json;base64,", "");
      const decoded = JSON.parse(atob(base64Json));
      setNftImage(decoded.image);
      setSelectedTokenId(escrowId);
    } catch (err) {
      alert("Gagal membaca tokenURI NFT (pastikan escrowId sudah di-mint)");
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-8">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex justify-between items-center">
            <h1 className="text-2xl font-bold text-purple-400">Buyer Orders &amp; Receipt</h1>
            <button onClick={loadOrders} className="px-3 py-1.5 rounded bg-slate-800 text-xs">
              Refresh
            </button>
          </div>

          {orders.map((o) => (
            <div key={o.id} className="p-5 bg-slate-900 border border-slate-800 rounded-xl space-y-3">
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="font-semibold text-lg">{o.itemName}</h2>
                  <p className="text-xs text-slate-400">
                    Escrow #{o.escrowId ?? "-"} &bull; Kurir: {o.courier} &bull; Resi:{" "}
                    <span className="text-amber-400 font-mono">{o.awb || "Belum terbit"}</span>
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs bg-slate-800 text-purple-300 font-medium">
                  {o.status}
                </span>
              </div>

              {o.escrowId && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800">
                  <button
                    onClick={() => handlePreviewNft(o.escrowId)}
                    className="px-3 py-1.5 rounded bg-purple-600 hover:bg-purple-500 text-xs font-semibold"
                  >
                    Lihat On-Chain NFT Resi
                  </button>
                  <button
                    onClick={() => handleConfirmDelivery(o.escrowId)}
                    className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold"
                  >
                    Konfirmasi Barang Diterima
                  </button>
                  <button
                    onClick={() => handleRaiseDispute(o.escrowId)}
                    className="px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-xs font-semibold"
                  >
                    Ajukan Sanggahan (Dispute)
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Panel Preview SVG NFT On-Chain */}
        <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl h-fit">
          <h2 className="font-semibold text-sm text-slate-300 mb-3">
            Live On-Chain NFT Receipt {selectedTokenId ? `(#${selectedTokenId})` : ""}
          </h2>
          {nftImage ? (
            <img src={nftImage} alt="Escrow Receipt NFT" className="w-full rounded-lg border border-slate-700" />
          ) : (
            <div className="h-64 rounded-lg border border-dashed border-slate-700 flex items-center justify-center text-xs text-slate-500 text-center p-4">
              Klik &ldquo;Lihat On-Chain NFT Resi&rdquo; pada salah satu order untuk merender SVG langsung dari Smart
              Contract.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}