export interface SellerBadgeInfo {
  tierName: string;
  tierLevel: "NEW" | "VERIFIED" | "GOLD";
  feeRateLabel: string;
  completedOrders: number;
  disputedOrders: number;
  successRate: number;
  nftBalance: number;
  badgeStyle: string;
  dotColor: string;
  nextTargetText: string;
}

export function evaluateSellerBadge(params: {
  completedOrders: number;
  disputedOrders: number;
  nftBalance: number;
}): SellerBadgeInfo {
  const { completedOrders, disputedOrders, nftBalance } = params;
  const totalFinished = completedOrders + disputedOrders;
  const successRate =
    totalFinished > 0 ? Math.round((completedOrders / totalFinished) * 100) : 100;

  // Tier GOLD: Punya Badge NFT khusus ATAU >= 10 transaksi sukses dengan rasio >= 95%
  if (nftBalance > 0 || (completedOrders >= 10 && successRate >= 95)) {
    return {
      tierName: nftBalance > 0 ? "NFT Certified Merchant" : "Top Gold Merchant",
      tierLevel: "GOLD",
      feeRateLabel: "Tier Prioritas",
      completedOrders,
      disputedOrders,
      successRate,
      nftBalance,
      badgeStyle: "bg-[#E6EFE8] border-[#3D5A45] text-[#243B2B]",
      dotColor: "bg-[#3D5A45]",
      nextTargetText: "Tier tertinggi aktif! Reputasi toko tampil penuh di invoice pembeli.",
    };
  }

  // Tier VERIFIED: >= 3 transaksi sukses tanpa sengketa aktif
  if (completedOrders >= 3 && disputedOrders === 0) {
    const remaining = 10 - completedOrders;
    return {
      tierName: "Verified Merchant",
      tierLevel: "VERIFIED",
      feeRateLabel: "Tier Terverifikasi",
      completedOrders,
      disputedOrders,
      successRate,
      nftBalance,
      badgeStyle: "bg-[#EFE9DD] border-[#B47B38] text-[#6E471B]",
      dotColor: "bg-[#B47B38]",
      nextTargetText: `${remaining} transaksi sukses lagi menuju Top Gold Merchant.`,
    };
  }

  // Tier NEW: Merchant baru
  const remainingToVerified = Math.max(1, 3 - completedOrders);
  return {
    tierName: "New Merchant",
    tierLevel: "NEW",
    feeRateLabel: "Tier Standar",
    completedOrders,
    disputedOrders,
    successRate,
    nftBalance,
    badgeStyle: "bg-[#F6F2EA] border-[#D6CEC2] text-[#57534E]",
    dotColor: "bg-[#78716C]",
    nextTargetText: `Selesaikan ${remainingToVerified} pesanan sukses untuk membuka badge Verified.`,
  };
}