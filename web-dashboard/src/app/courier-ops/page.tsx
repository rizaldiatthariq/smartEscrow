"use client";

import { useState, useEffect, useCallback } from "react";

const COURIER_API_URL =
  process.env.NEXT_PUBLIC_COURIER_API_URL || "http://localhost:4001";

interface ShipmentItem {
  awb: string;
  escrowId: number;
  courier: string;
  buyerAddress?: string;
  sellerAddress?: string;
  usdAmountCents?: number;
  status: string;
}

export default function CourierOpsSimulatorPage() {
  const [awb, setAwb] = useState("");
  const [shipments, setShipments] = useState<ShipmentItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [sending, setSending] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);

  // Muat daftar resi (AWB) yang sudah terbit dari courier-dummy-api
  const loadShipments = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch(`${COURIER_API_URL}/v1/shipments`);
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.data)) {
        setShipments(json.data);
        if (json.data.length > 0) {
          setAwb((prev) => prev || json.data[0].awb);
        }
      }
    } catch (err: any) {
      setLogs((prev) => [
        `[${new Date().toLocaleTimeString()}] ERROR KONEKSI COURIER API (${COURIER_API_URL}): ${err.message}`,
        ...prev,
      ]);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadShipments();
  }, [loadShipments]);

  const triggerCourierScan = async (targetStatus: "SHIPPED" | "DELIVERED") => {
    if (!awb.trim()) {
      setLogs((prev) => [
        `[${new Date().toLocaleTimeString()}] ERROR: Pilih atau masukkan nomor resi (AWB) terlebih dahulu.`,
        ...prev,
      ]);
      return;
    }

    setSending(true);
    try {
      const res = await fetch(
        `${COURIER_API_URL}/v1/simulator/${encodeURIComponent(awb.trim())}/status`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: targetStatus }),
        }
      );

      const json = await res.json();
      if (res.ok && json.success) {
        const webhookInfo = json.webhook?.delivered
          ? `Webhook terkirim ke Gateway (HTTP ${json.webhook.statusCode}) & On-Chain Oracle`
          : `Peringatan Webhook: ${json.webhook?.info || "Gagal meneruskan ke Gateway"}`;

        setLogs((prev) => [
          `[${new Date().toLocaleTimeString()}] OK (${targetStatus}) -> Resi ${awb.trim()} (Escrow #${json.data?.escrowId}) | ${webhookInfo}`,
          ...prev,
        ]);
        loadShipments();
      } else {
        setLogs((prev) => [
          `[${new Date().toLocaleTimeString()}] GAGAL (${res.status}): ${json.error || "Update status ditolak"}`,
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
            Panel demonstrasi untuk menyimulasikan scan resi ekspedisi ke Courier API, Payment Gateway, &amp; Smart Contract.
          </p>
        </div>

        <button
          type="button"
          onClick={loadShipments}
          disabled={loadingList}
          className="px-3.5 py-2 rounded-xl bg-[#EFE9DD] border border-[#D6CEC2] hover:border-[#292524] text-xs font-mono cursor-pointer self-start sm:self-auto disabled:opacity-50"
        >
          {loadingList ? "Memuat..." : "Refresh Daftar Resi"}
        </button>
      </div>

      {/* Form Kontrol Scan Kurir */}
      <div className="retro-card p-6 space-y-5">
        <div className="space-y-1.5">
          <label className="block text-xs font-mono font-semibold text-[#1C1917]">
            1. Pilih Paket Aktif atau Ketik Nomor Resi (AWB)
          </label>
          {shipments.length > 0 ? (
            <select
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#EFE9DD] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-xs font-mono mb-2"
              value={awb}
              onChange={(e) => setAwb(e.target.value)}
            >
              {shipments.map((s) => (
                <option key={s.awb} value={s.awb}>
                  {s.awb} — Escrow #{s.escrowId} ({s.courier} &bull; Status: {s.status})
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs font-mono text-[#78716C] py-1">
              Belum ada nomor resi di Courier API. Pastikan Payment Gateway sudah menyinkronkan deposit on-chain.
            </p>
          )}
          <input
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F2EA] border border-[#D6CEC2] focus:border-[#292524] focus:outline-none text-sm font-mono"
            placeholder="Contoh: JNE-482910"
            value={awb}
            onChange={(e) => setAwb(e.target.value)}
          />
        </div>

        <div className="space-y-2 pt-2 border-t border-dashed border-[#D6CEC2]">
          <span className="block text-xs font-mono font-semibold text-[#1C1917]">
            2. Simulasikan Scan Ekspedisi (Otomatis Trigger Webhook &amp; On-Chain):
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={sending || !awb.trim()}
              onClick={() => triggerCourierScan("SHIPPED")}
              className="retro-btn-secondary py-2.5 px-3 rounded-xl text-xs font-mono font-semibold cursor-pointer disabled:opacity-50"
            >
              {sending ? "Memproses..." : "1. Kurir Scan Paket (SHIPPED)"}
            </button>
            <button
              type="button"
              disabled={sending || !awb.trim()}
              onClick={() => triggerCourierScan("DELIVERED")}
              className="retro-btn-primary py-2.5 px-3 rounded-xl text-xs font-mono font-semibold cursor-pointer disabled:opacity-50"
            >
              {sending ? "Memproses..." : "2. Paket Tiba di Tujuan (DELIVERED)"}
            </button>
          </div>
        </div>
      </div>

      {/* Live Console Log */}
      <div className="retro-card p-5 bg-[#1C1917] text-[#F6F2EA] space-y-2">
        <div className="flex items-center justify-between text-[11px] font-mono text-[#A8A29E]">
          <span>LIVE COURIER &amp; ORACLE RELAY LOG</span>
          <span>Target: {COURIER_API_URL}/v1/simulator</span>
        </div>
        <div className="font-mono text-xs space-y-1.5 max-h-48 overflow-y-auto pt-1">
          {logs.length === 0 ? (
            <p className="text-[#78716C]">
              Menunggu simulasi scan kurir... Pilih resi di atas lalu klik SHIPPED atau DELIVERED.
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