"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccount, useConnect, useDisconnect, useChainId } from "wagmi";
import { injected } from "wagmi/connectors";

export function Navbar() {
  const pathname = usePathname();
  const { address, isConnected } = useAccount();
  const { connect } = useConnect();
  const { disconnect } = useDisconnect();
  const chainId = useChainId();

  // Sembunyikan navigasi saat berada di pop-up kasir /checkout
  if (pathname?.startsWith("/checkout")) {
    return null;
  }

  const navItems = [
    { href: "/", label: "Portal Utama" },
    { href: "/seller", label: "Seller / Merchant" },
    { href: "/buyer", label: "Buyer / Pembeli" },
  ];

  const isSepolia = chainId === 11155111;

  return (
    <header className="sticky top-0 z-40 bg-[#F6F2EA]/95 backdrop-blur border-b border-[#D6CEC2]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand Logo */}
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="w-8 h-8 rounded-lg bg-[#C2593F] border-[1.5px] border-[#292524] shadow-[2px_2px_0px_#292524] flex items-center justify-center text-[#FFFDF9] font-serif font-bold text-base">
            S
          </div>
          <div className="leading-tight">
            <span className="font-serif font-bold text-lg tracking-tight text-[#1C1917] block">
              SmartEscrow
            </span>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#78716C] block">
              Web3 Settlement
            </span>
          </div>
        </Link>

        {/* Navigation Links */}
        <nav className="hidden md:flex items-center gap-1.5 bg-[#EFE9DD] p-1 rounded-xl border border-[#D6CEC2]">
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#FFFDF9] text-[#1C1917] border border-[#292524] shadow-[1.5px_1.5px_0px_#292524] font-semibold"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Wallet & Network Status */}
        <div className="flex items-center gap-2.5">
          {isConnected && (
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border ${
                isSepolia
                  ? "bg-[#E6EFE8] text-[#2F4F38] border-[#9BB5A2]"
                  : "bg-[#FBEAE5] text-[#9E3B24] border-[#E2A596]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isSepolia ? "bg-[#3D5A45]" : "bg-[#C2593F]"
                }`}
              />
              {isSepolia ? "Sepolia" : "Wrong Network"}
            </span>
          )}

          {!isConnected ? (
            <button
              onClick={() => connect({ connector: injected() })}
              className="retro-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Connect Wallet
            </button>
          ) : (
            <button
              onClick={() => disconnect()}
              title="Klik untuk putuskan koneksi wallet"
              className="px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#292524] text-xs font-mono text-[#1C1917] hover:bg-[#EFE9DD] cursor-pointer"
            >
              {address?.slice(0, 6)}...{address?.slice(-4)}
            </button>
          )}
        </div>
      </div>

      {/* Mobile Navigation */}
      <div className="flex md:hidden overflow-x-auto px-4 py-2 gap-2 border-t border-[#E7E0D4] bg-[#F6F2EA]">
        {navItems.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap px-3 py-1 rounded-lg text-xs ${
                active
                  ? "bg-[#292524] text-[#FFFDF9] font-semibold"
                  : "bg-[#EFE9DD] text-[#57534E]"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </header>
  );
}