"use client";

import { useState, useEffect } from "react";
import { fetchOrders } from "@/services/gatewayApi";

const GATEWAY_URL =
  process.env.NEXT_PUBLIC_GATEWAY_API_URL || "https://domainkamu.com/api-gateway";

export default function CourierOpsSimulatorPage() {
  const [webhookSecret, setWebhookSecret] = useState("");
  const [awb, setAwb] = useState("");
  const [status, setStatus] = useState<"PICKED_UP" | "IN_TRANSIT" | "DELIVERED">("DELIVERED");
  const [activeOrders, setActiveOrders] = useState<any[]>([]);
  const [sending, setSending] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);

  // Muat daftar order yang sudah memiliki resi AWB agar mudah dipilih saat demo
  const loadShipments = async () => {
    const res = await fetchOrders();
    if (res.success && Array.isArray(res.data)) {
      const withAwb = res.data.filter((o: any) => Boolean(o.awb));
      setActiveOrders(withAwb);
      if (!awb && withAwb.length > 0) {
        setAwb(withAwb[0].awb);
      }
    }
  };

  useEffect(() => {
    const saved = sessionStorage.getItem("courier_ops_secret");
    if (saved) setWebhookSecret(saved);
    loadShipments();
  }, []);

  const handleSecretChange = (val: string) => {
    setWebhookSecret(val);
    sessionStorage.setItem("courier_ops_secret", val);
  };

  const triggerWebhook = async (targetStatus: "PICKED_UP" | "IN_TRANSIT" | "DELIVERED") => {
    if (!webhookSecret.trim()) {
      setLogs((prev) => [
        `[${new Date().toLocaleTimeString()}] ERROR: Masukkan WEBHOOK_SECRET terlebih dahulu.`,
        ...prev,
      ]);
      return;
    }
    if (!awb.trim()) {
      setLogs((prev) => [
        `[${new Date().toLocaleTimeString()}] ERROR: Pilih atau masukkan nomor resi (AWB).`,
        ...prev,
      ]);
      return;
    }

    setSending(true);
    setStatus(targetStatus);
    try {
      const res = await fetch(`${GATEWAY_URL}/api/webhooks/courier`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-secret": webhookSecret.trim(),
        },
        body: JSON.stringify({
          awb: awb.trim(),
          status: targetStatus,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setLogs((prev) => [
          `[${new Date().toLocaleTimeString()}] OK (${targetStatus}) -> AWB ${awb.trim()} diteruskan ke Gateway & On-Chain Oracle.`,
          ...prev,
        ]);
        loadShipments();
      } else {
        setLogs((prev) => [
          `[${new Date().toLocaleTimeString()}] GAGAL (${res.status}): ${data.error || "Webhook ditolak"}`,
          ...prev,
        ]);
      }
    } catch (err: any) {
      setLogs((prev) => [
        `[${new Date().toLocaleTimeString()}] NETWORK ERROR: ${err.message}`,
        ...prev,
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      {/* Header Simulator */}
      <div className="border-b border-[#D6CEC2] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="text-xs font-mono uppercase tracking-wider text-[#B47B38] font-semibold">
            Internal Logistics &amp; Oracle Bridge Simulator
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#1C1917] mt-1">
            Courier Webhook Console
          </h1>
          <p className="text-xs text-[#57534E] mt-1">
            Panel demonstrasi untuk menyimulasikan pembaruan status logistik ekspedisi ke Payment Gateway &amp; Smart Contract.
          </p>
        </div>

        <button
          type="button"
          onClick={loadShipments}
          className="px-3.5 py-2 rounded-xl bg-[#EFE9DD] border border-[#D6CEC2] hover:border-[#292524] text-xs font-mono cursor-pointer self-start sm:self-auto"
        >
          Refresh Daftar Resi
        </button>
      </div>

      {/* Form Kontrol Webhook */}
      <div className="retro-card p-6 space-y-5">
        <div className="space-y-1.5">
          <label className="block text-xs font-mono font-semibold text-[#1C1917]">
            1. Kunci Autentikasi Server (WEBHOOK_SECRET)
          </label>
          <input
            type="password"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-sm font-mono"
            placeholder="Masukkan WEBHOOK_SECRET dari .env..."
            value={webhookSecret}
            onChange={(e) => handleSecretChange(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-mono font-semibold text-[#1C1917]">
            2. Pilih Paket Aktif atau Ketik Nomor Resi (AWB)
          </label>
          {activeOrders.length > 0 && (
            <select
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#EFE9DD] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-xs font-mono mb-2"
              value={awb}
              onChange={(e) => setAwb(e.target.value)}
            >
              {activeOrders.map((o) => (
                <option key={o.id} value={o.awb}>
                  {o.awb} — {o.itemName} ({o.courier} • Status: {o.status})
                </option>
              ))}
            </select>
          )}
          <input
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-sm font-mono"
            placeholder="Contoh: JNE-1739..."
            value={awb}
            onChange={(e) => setAwb(e.target.value)}
          />
        </div>

        <div className="space-y-2 pt-2 border-t border-dashed border-[#D6CEC2]">
          <span className="block text-xs font-mono font-semibold text-[#1C1917]">
            3. Kirim Event Status Logistik ke Gateway:
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              disabled={sending}
              onClick={() => triggerWebhook("PICKED_UP")}
              className="retro-btn-secondary py-2.5 px-3 rounded-xl text-xs font-mono font-semibold cursor-pointer disabled:opacity-50"
            >
              1. Paket Dijemput
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => triggerWebhook("IN_TRANSIT")}
              className="retro-btn-secondary py-2.5 px-3 rounded-xl text-xs font-mono font-semibold cursor-pointer disabled:opacity-50"
            >
              2. Dalam Pengiriman
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => triggerWebhook("DELIVERED")}
              className="retro-btn-primary py-2.5 px-3 rounded-xl text-xs font-mono font-semibold cursor-pointer disabled:opacity-50"
            >
              3. Paket Tiba (DELIVERED)
            </button>
          </div>
        </div>
      </div>

      {/* Live Console Log */}
      <div className="retro-card p-5 bg-[#1C1917] text-[#F6F2EA] space-y-2">
        <div className="flex items-center justify-between text-[11px] font-mono text-[#A8A29E]">
          <span>LIVE WEBHOOK &amp; ORACLE RELAY LOG</span>
          <span>Target: {GATEWAY_URL}/api/webhooks/courier</span>
        </div>
        <div className="font-mono text-xs space-y-1.5 max-h-48 overflow-y-auto pt-1">
          {logs.length === 0 ? (
            <p className="text-[#78716C]">
              Menunggu simulasi event kurir... Klik salah satu tombol status di atas saat demo.
            </p>
          ) : (
            logs.map((entry, idx) => (
              <div key={idx} className="leading-relaxed">
                {entry}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}