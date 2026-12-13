const express = require("express");
const { PrismaClient } = require("@prisma/client");
const verifyApiKey = require("../middleware/verifyApiKey");
const { getContract } = require("../workers/chainListener");

const router = express.Router();
const prisma = new PrismaClient();

// Merchant membuat invoice checkout (dilindungi API Key)
router.post("/session", verifyApiKey, async (req, res) => {
  const { itemName, usdAmountCents, courier } = req.body;

  if (!itemName || !usdAmountCents || !courier) {
    return res
      .status(400)
      .json({ error: "itemName, usdAmountCents, dan courier wajib diisi" });
  }

  try {
    const order = await prisma.order.create({
      data: {
        merchantId: req.merchant.id,
        itemName,
        usdAmountCents: Number(usdAmountCents),
        courier: courier.toUpperCase(),
      },
    });

    // Opsional: ambil estimasi kurs ETH/USD secara aman tanpa menggagalkan order
    let ethUsdPrice = null;
    try {
      const contract = getContract();
      if (contract && typeof contract.getEthUsdPrice === "function") {
        const raw = await contract.getEthUsdPrice();
        ethUsdPrice = Number(raw) / 1e8;
      }
    } catch (priceErr) {
      console.warn(
        "[Checkout Session] Skip estimasi ethUsdPrice:",
        priceErr.message
      );
    }

    const frontendBaseUrl =
      process.env.FRONTEND_URL || "http://localhost:3000";

    return res.status(201).json({
      success: true,
      checkoutUrl: `${frontendBaseUrl}/checkout/${order.id}`,
      data: {
        order,
        sellerWallet: req.merchant.walletAddress,
        ethUsdPrice,
      },
    });
  } catch (err) {
    console.error("[Checkout Session Error]:", err);
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;