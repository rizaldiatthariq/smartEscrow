import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-8">
      <div className="max-w-4xl mx-auto space-y-8">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Web3 Escrow Payment Gateway
          </span>
          <h1 className="text-3xl font-bold mt-1">SmartEscrow Control Center</h1>
          <p className="text-slate-400 mt-2">
            Pilih peran di bawah ini untuk menguji alur transaksi escrow dari pembuatan invoice, pembayaran on-chain,
            auto-waybill kurir, hingga pencairan dana otomatis.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            href="/seller"
            className="p-6 rounded-xl bg-slate-900 border border-slate-800 hover:border-emerald-500 transition"
          >
            <h2 className="text-xl font-semibold text-emerald-400">1. Merchant / Seller Dashboard</h2>
            <p className="text-sm text-slate-400 mt-2">
              Daftar API Key toko, buat link checkout produk, pantau nomor resi AWB otomatis, & lihat status NFT Resi.
            </p>
          </Link>

          <Link
            href="/checkout"
            className="p-6 rounded-xl bg-slate-900 border border-slate-800 hover:border-sky-500 transition"
          >
            <h2 className="text-xl font-semibold text-sky-400">2. Checkout Page (Pembayaran)</h2>
            <p className="text-sm text-slate-400 mt-2">
              Hubungkan MetaMask sebagai Buyer, lihat konversi kurs ETH/USD real-time, & kunci dana ke Smart Contract.
            </p>
          </Link>

          <Link
            href="/courier-panel"
            className="p-6 rounded-xl bg-slate-900 border border-slate-800 hover:border-amber-500 transition"
          >
            <h2 className="text-xl font-semibold text-amber-400">3. Courier Simulator Panel</h2>
            <p className="text-sm text-slate-400 mt-2">
              Simulasikan petugas ekspedisi men-scan paket (SHIPPED &rarr; DELIVERED) dan memicu webhook ke blockchain.
            </p>
          </Link>

          <Link
            href="/buyer"
            className="p-6 rounded-xl bg-slate-900 border border-slate-800 hover:border-purple-500 transition"
          >
            <h2 className="text-xl font-semibold text-purple-400">4. Buyer Order & NFT Receipt</h2>
            <p className="text-sm text-slate-400 mt-2">
              Lacak paket, preview SVG NFT Resi on-chain yang berubah dinamis, & konfirmasi barang diterima / sanggah.
            </p>
          </Link>
        </div>
      </div>
    </main>
  );
}