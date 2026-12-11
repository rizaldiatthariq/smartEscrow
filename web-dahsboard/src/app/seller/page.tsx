"use client";

import { useState, useEffect } from "react";
import { registerMerchant, createCheckoutSession, fetchOrders } from "@/services/gatewayApi";

export default function SellerPage() {
  const [name, setName] = useState("Toko Gadget Web3");
  const [walletAddress, setWalletAddress] = useState("0x70997970C51812dc3A010C7d01b50e0d17dc79C8");
  const [apiKey, setApiKey] = useState("");

  const [itemName, setItemName] = useState("Mechanical Keyboard Pro");
  const [usdAmount, setUsdAmount] = useState("100");
  const [courier, setCourier] = useState("JNE");

  const [orders, setOrders] = useState<any[]>([]);
  const [message, setMessage] = useState("");

  const loadOrders = async () => {
    const res = await fetchOrders();
    if (res.success) setOrders(res.data);
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await registerMerchant(name, walletAddress);
    if (res.success) {
      setApiKey(res.data.apiKey);
      setMessage(`Merchant terdaftar! API Key: ${res.data.apiKey}`);
    } else {
      setMessage(`Error: ${res.error}`);
    }
  };

  const handleCreateCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey) return setMessage("Masukkan atau generate API Key terlebih dahulu.");
    const res = await createCheckoutSession(apiKey, {
      itemName,
      usdAmountCents: Math.round(Number(usdAmount) * 100),
      courier,
    });
    if (res.success) {
      setMessage(`Invoice dibuat! Order ID: ${res.data.order.id}`);
      loadOrders();
    } else {
      setMessage(`Error: ${res.error}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-8">
      <div className="max-w-5xl mx-auto space-y-8">
        <h1 className="text-2xl font-bold text-emerald-400">Merchant / Seller Dashboard</h1>

        {message && (
          <div className="p-3 rounded-lg bg-slate-900 border border-emerald-600 text-sm text-emerald-300">
            {message}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Form Registrasi Merchant */}
          <form onSubmit={handleRegister} className="p-6 bg-slate-900 rounded-xl border border-slate-800 space-y-4">
            <h2 className="font-semibold text-lg">1. Generate API Key Toko</h2>
            <input
              className="w-full p-2.5 rounded bg-slate-800 border border-slate-700 text-sm"
              placeholder="Nama Toko"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              className="w-full p-2.5 rounded bg-slate-800 border border-slate-700 text-sm font-mono"
              placeholder="Wallet Address Seller (0x...)"
              value={walletAddress}
              onChange={(e) => setWalletAddress(e.target.value)}
            />
            <button className="w-full py-2.5 rounded bg-emerald-600 hover:bg-emerald-500 font-semibold text-sm">
              Simpan & Ambil API Key
            </button>
          </form>

          {/* Form Buat Checkout Session */}
          <form onSubmit={handleCreateCheckout} className="p-6 bg-slate-900 rounded-xl border border-slate-800 space-y-4">
            <h2 className="font-semibold text-lg">2. Buat Invoice Checkout</h2>
            <input
              className="w-full p-2.5 rounded bg-slate-800 border border-slate-700 text-sm font-mono"
              placeholder="x-api-key (sk_live_...)"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
            <input
              className="w-full p-2.5 rounded bg-slate-800 border border-slate-700 text-sm"
              placeholder="Nama Barang"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                className="p-2.5 rounded bg-slate-800 border border-slate-700 text-sm"
                placeholder="Harga (USD)"
                value={usdAmount}
                onChange={(e) => setUsdAmount(e.target.value)}
              />
              <select
                className="p-2.5 rounded bg-slate-800 border border-slate-700 text-sm"
                value={courier}
                onChange={(e) => setCourier(e.target.value)}
              >
                <option value="JNE">JNE</option>
                <option value="SICEPAT">SICEPAT</option>
                <option value="JNT">J&amp;T</option>
              </select>
            </div>
            <button className="w-full py-2.5 rounded bg-sky-600 hover:bg-sky-500 font-semibold text-sm">
              Buat Sesi Checkout
            </button>
          </form>
        </div>

        {/* Tabel Daftar Order */}
        <div className="p-6 bg-slate-900 rounded-xl border border-slate-800">
          <div className="flex justify-between items-center mb-4">
            <h2 className="font-semibold text-lg">Daftar Order & Auto-Waybill</h2>
            <button onClick={loadOrders} className="text-xs px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700">
              Refresh
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2">Order ID</th>
                  <th>Escrow #</th>
                  <th>Barang</th>
                  <th>Total</th>
                  <th>Kurir / AWB</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3 font-mono text-xs">{o.id.slice(0, 8)}...</td>
                    <td>{o.escrowId ?? "-"}</td>
                    <td>{o.itemName}</td>
                    <td>${(o.usdAmountCents / 100).toFixed(2)}</td>
                    <td className="font-mono text-xs">
                      {o.courier} / <span className="text-amber-400">{o.awb || "Menunggu Bayar"}</span>
                    </td>
                    <td>
                      <span className="px-2 py-0.5 rounded text-xs bg-slate-800 text-emerald-400">{o.status}</span>
                    </td>
                    <td>
                      <a href={`/checkout?orderId=${o.id}`} className="text-sky-400 hover:underline text-xs">
                        Buka Checkout &rarr;
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}