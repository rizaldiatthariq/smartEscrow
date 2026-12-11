import Link from "next/link";

export default function HomePage() {
  const portals = [
    {
      role: "PORTAL PENJUAL",
      title: "Merchant & Seller",
      desc: "Daftarkan alamat wallet toko, kelola API Key integrasi website, buat tautan tagihan (invoice), dan pantau pencairan dana secara transparan.",
      href: "/seller",
      cta: "Masuk sebagai Seller",
      badge: "API & Kelola Toko",
      accent: "bg-[#C2593F]",
    },
    {
      role: "PORTAL PEMBELI",
      title: "Buyer & Pelacakan",
      desc: "Selesaikan pembayaran tagihan aktif, pantau status resi ekspedisi secara real-time, lihat NFT Resi on-chain, dan konfirmasi penerimaan paket.",
      href: "/buyer",
      cta: "Masuk sebagai Buyer",
      badge: "Bayar & NFT Resi",
      accent: "bg-[#3D5A45]",
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-12">
      {/* Hero Section */}
      <section className="text-center max-w-2xl mx-auto space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EFE9DD] border border-[#D6CEC2] text-xs font-mono text-[#57534E]">
          <span className="w-2 h-2 rounded-full bg-[#3D5A45]" />
          SISTEM PEMBAYARAN ESCROW TERDESENTRALISASI
        </div>
        <h1 className="font-serif text-3xl sm:text-5xl font-bold tracking-tight text-[#1C1917] leading-tight">
          Transaksi Aman dengan Jaminan Kontrak Pintar.
        </h1>
        <p className="text-sm sm:text-base text-[#57534E] leading-relaxed">
          Pilih portal sesuai peran Anda. Dana pembeli dikunci di jaringan blockchain hingga nomor resi diterbitkan oleh ekspedisi dan paket dikonfirmasi tiba.
        </p>
      </section>

      {/* Role Selection Grid (2 Portal Utama) */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {portals.map((item) => (
          <div
            key={item.href}
            className="retro-card p-6 sm:p-8 flex flex-col justify-between space-y-6"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono font-semibold tracking-wider text-[#78716C]">
                  {item.role}
                </span>
                <span className="px-2.5 py-0.5 rounded-md bg-[#F6F2EA] border border-[#D6CEC2] text-[11px] font-mono text-[#44403C]">
                  {item.badge}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span
                  className={`w-3 h-3 shrink-0 rounded-full border border-[#292524] ${item.accent}`}
                />
                <h2 className="font-serif text-2xl font-bold text-[#1C1917]">
                  {item.title}
                </h2>
              </div>

              <p className="text-sm text-[#57534E] leading-relaxed">
                {item.desc}
              </p>
            </div>

            <div className="pt-2">
              <Link
                href={item.href}
                className="retro-btn-primary inline-flex items-center justify-center w-full py-3 px-4 rounded-xl text-sm font-semibold"
              >
                {item.cta} &rarr;
              </Link>
            </div>
          </div>
        ))}
      </section>

      {/* Alur Kerja Singkat */}
      <section className="retro-card-soft p-6 bg-[#EFE9DD]/60">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="space-y-1">
            <span className="font-mono font-bold text-[#C2593F]">01. BUAT TAGIHAN</span>
            <p className="text-[#57534E]">
              Merchant menerbitkan sesi tagihan via API toko atau tautan pembayaran langsung.
            </p>
          </div>
          <div className="space-y-1">
            <span className="font-mono font-bold text-[#3D5A45]">02. KUNCI DANA &amp; RESI</span>
            <p className="text-[#57534E]">
              Pembeli membayar via checkout; sistem otomatis menerbitkan resi ekspedisi &amp; NFT Resi.
            </p>
          </div>
          <div className="space-y-1">
            <span className="font-mono font-bold text-[#1C1917]">03. CAIRKAN DANA</span>
            <p className="text-[#57534E]">
              Ekspedisi mengirim webhook paket tiba dan pembeli mengonfirmasi untuk mencairkan dana.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}