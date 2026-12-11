export const SMART_ESCROW_ADDRESS = (process.env.NEXT_PUBLIC_SMART_ESCROW_ADDRESS ||
  "0x0000000000000000000000000000000000000000") as `0x${string}`;

export const ESCROW_NFT_ADDRESS = (process.env.NEXT_PUBLIC_ESCROW_NFT_ADDRESS ||
  "0x92be71b344615B7c5ecf1f76092900493999224C") as `0x${string}`;

export const SMART_ESCROW_ABI = [
  {
    name: "getDepositQuote",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "_seller", type: "address" },
      { name: "_usdAmountCents", type: "uint256" },
      { name: "_feePayer", type: "uint8" },
    ],
    outputs: [
      { name: "baseEthWei", type: "uint256" },
      { name: "bufferEthWei", type: "uint256" },
      { name: "feeEthWei", type: "uint256" },
      { name: "totalBuyerWei", type: "uint256" },
    ],
  },
  {
    name: "deposit",
    type: "function",
    stateMutability: "payable",
    inputs: [
      { name: "_seller", type: "address" },
      { name: "_usdAmountCents", type: "uint256" },
      { name: "_courier", type: "string" },
      { name: "_warrantyDuration", type: "uint64" },
      { name: "_feePayer", type: "uint8" },
    ],
    outputs: [{ name: "escrowId", type: "uint256" }],
  },
  {
    name: "finalizeOrder",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "_escrowId", type: "uint256" }],
    outputs: [],
  },
  {
    name: "raiseDispute",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "_escrowId", type: "uint256" },
      { name: "_reason", type: "string" },
    ],
    outputs: [],
  },
  {
    name: "orders",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "", type: "uint256" }],
    outputs: [
      { name: "escrowId", type: "uint256" },
      { name: "buyer", type: "address" },
      { name: "seller", type: "address" },
      { name: "usdAmountCents", type: "uint256" },
      { name: "lockedWei", type: "uint256" },
      { name: "feeWei", type: "uint256" },
      { name: "warrantyDuration", type: "uint64" },
      { name: "deliveredAt", type: "uint64" },
      { name: "receiptTokenId", type: "uint256" },
      { name: "courier", type: "string" },
      { name: "awb", type: "string" },
      { name: "feePayer", type: "uint8" },
      { name: "status", type: "uint8" },
    ],
  },
] as const;

export const ESCROW_NFT_ABI = [
  {
    name: "tokenURI",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ name: "", type: "string" }],
  },
] as const;