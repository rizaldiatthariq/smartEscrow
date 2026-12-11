const express = require("express");
const crypto = require("crypto");
const { PrismaClient } = require("@prisma/client");

const router = express.Router();
const prisma = new PrismaClient();

// Daftar merchant baru & dapatkan API Key
router.post("/register", async (req, res) => {
  const { name, walletAddress } = req.body;
  if (!name || !walletAddress) {
    return res.status(400).json({ error: "name dan walletAddress wajib diisi" });
  }

  try {
    const apiKey = `sk_live_${crypto.randomBytes(16).toString("hex")}`;
    const merchant = await prisma.merchant.upsert({
      where: { walletAddress },
      update: { name },
      create: { name, walletAddress, apiKey },
    });
    return res.status(201).json({ success: true, data: merchant });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;