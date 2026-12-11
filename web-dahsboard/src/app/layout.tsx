import "./globals.css";
import type { Metadata } from "next";
import { Providers } from "./providers";
import { Navbar } from "./components/Navbar";

export const metadata: Metadata = {
  title: "SmartEscrow — Decentralized Escrow & Auto-Waybill Gateway",
  description: "Sistem pembayaran escrow Web3 terdesentralisasi dengan otomatisasi resi pengiriman dan jaminan kontrak pintar.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen flex flex-col bg-[#F6F2EA] text-[#1C1917]">
        <Providers>
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-[#D6CEC2] py-6 px-4 text-center text-xs text-[#78716C] font-mono">
            SmartEscrow Protocol &bull; Ethereum Sepolia Network &bull; Automated Waybill &amp; On-Chain Receipt
          </footer>
        </Providers>
      </body>
    </html>
  );
}