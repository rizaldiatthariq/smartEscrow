const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function verifyApiKey(req, res, next) {
  const apiKey = req.headers["x-api-key"];
  if (!apiKey) {
    return res.status(401).json({ error: "Header x-api-key wajib disertakan" });
  }

  const merchant = await prisma.merchant.findUnique({ where: { apiKey } });
  if (!merchant) {
    return res.status(403).json({ error: "API Key tidak valid" });
  }

  req.merchant = merchant;
  next();
}

module.exports = verifyApiKey;