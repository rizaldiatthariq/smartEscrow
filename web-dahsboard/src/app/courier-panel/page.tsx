"use client";

import { useState, useEffect } from "react";
import { fetchAllShipments, simulateCourierScan } from "@/services/gatewayApi";

export default function CourierPanelPage() {
  const [shipments, setShipments] = useState<any[]>([]);
  const [loadingAwb, setLoadingAwb] = useState<string | null>(null);

  const loadShipments = async () => {
    const res = await fetchAllShipments();
    if (res.success) setShipments(res.data);
  };

  useEffect(() => {
    loadShipments();
  }, []);

  const handleScan = async (awb: string, status: "SHIPPED" | "DELIVERED") => {
    setLoadingAwb(awb);
    await simulateCourierScan(awb, status);
    await loadShipments();
    setLoadingAwb(null);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-amber-400">Courier Operations Simulator</h1>
            <p className="text-sm text-slate-400">
              Klik tombol scan di bawah untuk mengirim webhook status kurir ke Payment Gateway &amp; Smart Contract.
            </p>
          </div>
          <button onClick={loadShipments} className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs">
            Refresh Resi
          </button>
        </div>

        <div className="space-y-4">
          {shipments.length === 0 && (
            <p className="text-sm text-slate-400">Belum ada resi yang terbit. Lakukan pembayaran checkout dulu.</p>
          )}
          {shipments.map((s) => (
            <div
              key={s.awb}
              className="p-5 bg-slate-900 border border-slate-800 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-lg text-amber-400">{s.awb}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    Escrow #{s.escrowId}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-700">
                    {s.status}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Kurir: {s.courier} | Terakhir diperbarui: {s.history?.[s.history.length - 1]?.note}
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  disabled={loadingAwb === s.awb || s.status !== "AWAITING_PICKUP"}
                  onClick={() => handleScan(s.awb, "SHIPPED")}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-semibold"
                >
                  Scan SHIPPED
                </button>
                <button
                  disabled={loadingAwb === s.awb || s.status === "DELIVERED"}
                  onClick={() => handleScan(s.awb, "DELIVERED")}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold"
                >
                  Scan DELIVERED
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}