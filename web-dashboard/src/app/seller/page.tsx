"use client";

import { useState, useEffect, useMemo } from "react";
import { useAccount, usePublicClient, useSignMessage } from "wagmi";
import { ESCROW_NFT_ADDRESS } from "@/config/contracts";
import { registerMerchant, createCheckoutSession, fetchOrders } from "@/services/gatewayApi";
import { evaluateSellerBadge } from "@/utils/sellerBadge";

const GATEWAY_URL =
  process.env.NEXT_PUBLIC_GATEWAY_API_URL || "https://domainkamu.com/api-gateway";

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

export default function SellerPage() {
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient();
  const { signMessageAsync, isPending: isSigning } = useSignMessage();

  const [name, setName] = useState("");
  const [apiKey, setApiKey] = useState("");

  const [itemName, setItemName] = useState("");
  const [usdAmount, setUsdAmount] = useState("");
  const [courier, setCourier] = useState("JNE");

  const [allOrders, setAllOrders] = useState<any[]>([]);
  const [nftBalance, setNftBalance] = useState<number>(0);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [snippetTab, setSnippetTab] = useState<"js" | "curl">("js");
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const loadSellerData = async () => {
    if (!isConnected || !address) {
      setAllOrders([]);
      setNftBalance(0);
      return;
    }

    const res = await fetchOrders();
    if (res.success) setAllOrders(res.data || []);

    if (publicClient) {
      try {
        const bal = await publicClient.readContract({
          address: SELLER_BADGE_NFT_ADDRESS,
          abi: ERC721_BALANCE_ABI,
          functionName: "balanceOf",
          args: [address],
        });
        setNftBalance(Number(bal ?? 0));
      } catch {
        setNftBalance(0);
      }
    }
  };

  useEffect(() => {
    const savedKey = localStorage.getItem("smartescrow_seller_apikey");
    if (savedKey) setApiKey(savedKey);
  }, []);

  useEffect(() => {
    loadSellerData();
  }, [isConnected, address, apiKey, publicClient]);

  // Filter order khusus milik wallet Seller yang sedang terhubung
  const myOrders = useMemo(() => {
    if (!isConnected || !address) return [];
    const normalizedWallet = address.toLowerCase();
    return allOrders.filter(
      (o) => o.merchant?.walletAddress?.toLowerCase() === normalizedWallet
    );
  }, [allOrders, isConnected, address]);

  // Hitung badge reputasi Seller dari riwayat + NFT wallet
  const sellerBadge = useMemo(() => {
    const completedOrders = myOrders.filter((o) => o.status === "COMPLETED").length;
    const disputedOrders = myOrders.filter((o) => o.status === "DISPUTED").length;
    return evaluateSellerBadge({
      completedOrders,
      disputedOrders,
      nftBalance,
    });
  }, [myOrders, nftBalance]);

  const handleApiKeyChange = (val: string) => {
    setApiKey(val);
    if (val.trim()) {
      localStorage.setItem("smartescrow_seller_apikey", val.trim());
    } else {
      localStorage.removeItem("smartescrow_seller_apikey");
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConnected || !address) {
      return setMessage({
        type: "error",
        text: "Hubungkan wallet Sepolia Anda terlebih dahulu untuk memverifikasi kepemilikan toko.",
      });
    }
    if (!name.trim()) {
      return setMessage({ type: "error", text: "Nama toko wajib diisi." });
    }

    try {
      const authMessage = `SmartEscrow Merchant Registration\nStore: ${name.trim()}\nWallet: ${address}\nTimestamp: ${Date.now()}`;
      await signMessageAsync({ message: authMessage });

      const res = await registerMerchant(name.trim(), address);
      if (res.success) {
        handleApiKeyChange(res.data.apiKey);
        setMessage({
          type: "success",
          text: `Toko terverifikasi! API Key Anda: ${res.data.apiKey}`,
        });
        loadSellerData();
      } else {
        setMessage({ type: "error", text: res.error || "Gagal mendaftarkan merchant." });
      }
    } catch {
      setMessage({
        type: "error",
        text: "Verifikasi tanda tangan wallet dibatalkan atau gagal.",
      });
    }
  };

  const handleCreateCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConnected) {
      return setMessage({ type: "error", text: "Hubungkan wallet Seller terlebih dahulu." });
    }
    if (!apiKey.trim()) {
      return setMessage({ type: "error", text: "Masukkan atau generate API Key terlebih dahulu." });
    }
    if (!itemName.trim() || Number(usdAmount) <= 0) {
      return setMessage({ type: "error", text: "Nama barang dan nominal USD harus valid." });
    }

    const res = await createCheckoutSession(apiKey.trim(), {
      itemName: itemName.trim(),
      usdAmountCents: Math.round(Number(usdAmount) * 100),
      courier,
    });

    if (res.success) {
      setMessage({
        type: "success",
        text: `Tagihan berhasil dibuat! Order ID: ${res.data.order.id}`,
      });
      setItemName("");
      setUsdAmount("");
      loadSellerData();
    } else {
      setMessage({ type: "error", text: res.error || "Gagal membuat sesi checkout." });
    }
  };

  const copyCheckoutLink = (orderId: string) => {
    const url = `${window.location.origin}/checkout?orderId=${orderId}`;
    navigator.clipboard.writeText(url);
    setCopiedId(orderId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const displayApiKey = apiKey.trim() || "sk_live_API_KEY_TOKO_ANDA";

  const jsSnippet = `const res = await fetch("${GATEWAY_URL}/api/checkout/sessions", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": "${displayApiKey}"
  },
  body: JSON.stringify({
    itemName: "Sepatu Sneakers Kulit",
    usdAmountCents: 4500,
    courier: "JNE"
  })
});

const { data } = await res.json();
// Redirect pembeli ke: \${window.location.origin}/checkout?orderId=\${data.order.id}`;

  const curlSnippet = `curl -X POST "${GATEWAY_URL}/api/checkout/sessions" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${displayApiKey}" \\
  -d '{
    "itemName": "Sepatu Sneakers Kulit",
    "usdAmountCents": 4500,
    "courier": "JNE"
  }'`;

  const copyCodeSnippet = () => {
    navigator.clipboard.writeText(snippetTab === "js" ? jsSnippet : curlSnippet);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 2000);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D6CEC2] pb-6">
        <div>
          <span className="text-xs font-mono uppercase tracking-wider text-[#C2593F] font-semibold">
            Workspace Penjual Terproteksi
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#1C1917] mt-1">
            Merchant &amp; API Gateway Portal
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Riwayat transaksi, lencana reputasi NFT, dan kredensial toko terisolasi berdasarkan wallet Anda.
          </p>
        </div>

        {isConnected && address && (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono border font-semibold ${sellerBadge.badgeStyle}`}
            >
              <span className={`w-2 h-2 rounded-full ${sellerBadge.dotColor}`} />
              {sellerBadge.tierName}
            </span>
          </div>
        )}
      </div>

      {/* Kartu Status Reputasi & NFT Seller (Muncul saat wallet terhubung) */}
      {isConnected && address && (
        <div className="retro-card-soft p-5 bg-[#EFE9DD]/70 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono uppercase font-bold text-[#1C1917]">
                Status Badge Toko Anda (Tampil di Invoice Pembeli)
              </span>
            </div>
            <p className="text-xs text-[#57534E]">{sellerBadge.nextTargetText}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
            <div className="px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#D6CEC2]">
              <span className="text-[#78716C] block text-[10px]">ORDER SUKSES</span>
              <strong className="text-[#1C1917] text-sm">{sellerBadge.completedOrders}</strong>
            </div>
            <div className="px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#D6CEC2]">
              <span className="text-[#78716C] block text-[10px]">RASIO BERSIH</span>
              <strong className="text-[#3D5A45] text-sm">{sellerBadge.successRate}%</strong>
            </div>
            <div className="px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#D6CEC2]">
              <span className="text-[#78716C] block text-[10px]">NFT ON-CHAIN</span>
              <strong className="text-[#C2593F] text-sm">{sellerBadge.nftBalance} NFT</strong>
            </div>
          </div>
        </div>
      )}

      {/* Alert Banner */}
      {message && (
        <div
          className={`p-4 rounded-xl border text-sm font-mono break-all ${
            message.type === "success"
              ? "bg-[#E6EFE8] border-[#3D5A45] text-[#243B2B]"
              : "bg-[#FBEAE5] border-[#C2593F] text-[#8E321B]"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Forms Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Form 1: Registrasi Merchant dengan Wallet Signature */}
        <form onSubmit={handleRegister} className="retro-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-bold text-[#1C1917]">1. Verifikasi &amp; Buat Toko</h2>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#EFE9DD] text-[#57534E]">
              Wallet Auth
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#57534E]">Nama Toko / Website</label>
            <input
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-sm"
              placeholder="Contoh: Nusantara Coffee Roastery"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#57534E]">
              Wallet Penerima Dana (Otomatis dari Koneksi Wallet)
            </label>
            <input
              readOnly
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#EFE9DD] border border-[#D6CEC2] text-sm font-mono text-[#57534E] cursor-not-allowed"
              placeholder="Hubungkan wallet di pojok kanan atas..."
              value={isConnected && address ? address : ""}
            />
          </div>

          <button
            type="submit"
            disabled={!isConnected || isSigning}
            className="retro-btn-secondary w-full py-2.5 rounded-xl font-semibold text-sm disabled:opacity-50 cursor-pointer"
          >
            {!isConnected
              ? "Hubungkan Wallet untuk Mendaftar"
              : isSigning
              ? "Menunggu Tanda Tangan Wallet..."
              : "Tanda Tangani & Buat API Key"}
          </button>
        </form>

        {/* Form 2: Payment Link Manual */}
        <form onSubmit={handleCreateCheckout} className="retro-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-bold text-[#1C1917]">2. Payment Link Manual</h2>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#EFE9DD] text-[#57534E]">
              Invoice Satuan
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#57534E]">Merchant API Key</label>
            <input
              type="password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-sm font-mono"
              placeholder="sk_live_..."
              value={apiKey}
              onChange={(e) => handleApiKeyChange(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#57534E]">Nama Produk / Layanan</label>
            <input
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-sm"
              placeholder="Contoh: Kamera Analog Vintage"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#57534E]">Harga (USD)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-sm font-mono"
                placeholder="25.00"
                value={usdAmount}
                onChange={(e) => setUsdAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#57534E]">Ekspedisi</label>
              <select
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-sm"
                value={courier}
                onChange={(e) => setCourier(e.target.value)}
              >
                <option value="JNE">JNE Express</option>
                <option value="SICEPAT">SiCepat</option>
                <option value="JNT">J&amp;T Express</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={!isConnected}
            className="retro-btn-primary w-full py-2.5 rounded-xl font-semibold text-sm disabled:opacity-50 cursor-pointer"
          >
            Buat Tautan Tagihan Instan
          </button>
        </form>
      </div>

      {/* Developer API Integration Box */}
      <div className="retro-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#3D5A45] text-[#FFFDF9] text-[10px] font-mono uppercase">
                Otomatisasi Website
              </span>
              <h2 className="font-serif text-xl font-bold text-[#1C1917]">
                Integrasi REST API Toko Online
              </h2>
            </div>
            <p className="text-xs text-[#57534E] mt-1">
              Gunakan snippet ini di website toko Anda untuk membuat sesi checkout otomatis tanpa input manual.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-[#EFE9DD] p-1 border border-[#D6CEC2] text-xs font-mono">
              <button
                type="button"
                onClick={() => setSnippetTab("js")}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  snippetTab === "js" ? "bg-[#292524] text-[#FFFDF9]" : "text-[#57534E]"
                }`}
              >
                Fetch JS
              </button>
              <button
                type="button"
                onClick={() => setSnippetTab("curl")}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  snippetTab === "curl" ? "bg-[#292524] text-[#FFFDF9]" : "text-[#57534E]"
                }`}
              >
                cURL
              </button>
            </div>

            <button
              type="button"
              onClick={copyCodeSnippet}
              className="retro-btn-secondary px-3 py-1.5 rounded-lg text-xs font-mono font-semibold cursor-pointer"
            >
              {copiedSnippet ? "Kode Tersalin!" : "Salin Kode"}
            </button>
          </div>
        </div>

        <pre className="p-4 rounded-xl bg-[#1C1917] text-[#F6F2EA] text-xs font-mono overflow-x-auto leading-relaxed">
          <code>{snippetTab === "js" ? jsSnippet : curlSnippet}</code>
        </pre>
      </div>

      {/* Tabel Daftar Order Terisolasi */}
      <div className="retro-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif text-xl font-bold text-[#1C1917]">
              Riwayat Tagihan Toko Anda
            </h2>
            <p className="text-xs text-[#57534E]">
              Hanya menampilkan pesanan yang terhubung dengan wallet merchant Anda.
            </p>
          </div>
          <button
            onClick={loadSellerData}
            disabled={!isConnected}
            className="px-3.5 py-1.5 rounded-lg bg-[#EFE9DD] border border-[#D6CEC2] hover:border-[#292524] text-xs font-mono cursor-pointer disabled:opacity-50"
          >
            Muat Ulang
          </button>
        </div>

        {!isConnected ? (
          <div className="p-8 rounded-xl bg-[#F6F2EA] border border-dashed border-[#D6CEC2] text-center space-y-2">
            <p className="text-sm font-medium text-[#1C1917]">
              Riwayat Transaksi Dikunci
            </p>
            <p className="text-xs text-[#57534E]">
              Hubungkan wallet merchant Anda di pojok kanan atas untuk melihat daftar invoice dan status badge toko Anda.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-[#D6CEC2] text-xs font-mono text-[#78716C] uppercase">
                  <th className="py-3 px-2">Order ID</th>
                  <th className="py-3 px-2">Escrow</th>
                  <th className="py-3 px-2">Produk</th>
                  <th className="py-3 px-2">Nominal</th>
                  <th className="py-3 px-2">Kurir / Resi AWB</th>
                  <th className="py-3 px-2">Status</th>
                  <th className="py-3 px-2 text-right">Tautan Pembeli</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E0D4]">
                {myOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-sm text-[#78716C]">
                      Belum ada tagihan untuk wallet toko ini.
                    </td>
                  </tr>
                ) : (
                  myOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-[#F6F2EA]/70">
                      <td className="py-3.5 px-2 font-mono text-xs text-[#57534E]">
                        {o.id.slice(0, 8)}...
                      </td>
                      <td className="py-3.5 px-2 font-mono text-xs">
                        {o.escrowId !== null && o.escrowId !== undefined ? `#${o.escrowId}` : "-"}
                      </td>
                      <td className="py-3.5 px-2 font-medium text-[#1C1917]">{o.itemName}</td>
                      <td className="py-3.5 px-2 font-mono font-semibold">
                        ${(o.usdAmountCents / 100).toFixed(2)}
                      </td>
                      <td className="py-3.5 px-2 font-mono text-xs">
                        <span className="text-[#57534E]">{o.courier}</span> &bull;{" "}
                        <span className="text-[#B47B38] font-semibold">
                          {o.awb || "Menunggu Bayar"}
                        </span>
                      </td>
                      <td className="py-3.5 px-2">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-[#EFE9DD] border border-[#D6CEC2] text-[#1C1917]">
                          {o.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-2 text-right space-x-2">
                        <button
                          onClick={() => copyCheckoutLink(o.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#EFE9DD] hover:bg-[#E2D9C8] text-xs font-mono text-[#1C1917] cursor-pointer"
                        >
                          {copiedId === o.id ? "Tersalin!" : "Salin Link"}
                        </button>
                        <a
                          href={`/checkout?orderId=${o.id}`}
                          className="inline-block px-2.5 py-1 rounded-lg bg-[#292524] text-[#FFFDF9] text-xs font-mono hover:bg-[#44403C]"
                        >
                          Checkout &rarr;
                        </a>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}