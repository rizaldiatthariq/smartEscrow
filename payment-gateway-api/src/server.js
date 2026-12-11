require("dotenv").config();
const express = require("express");
const cors = require("cors");

const merchantRoutes = require("./routes/merchant.routes");
const checkoutRoutes = require("./routes/checkout.routes");
const orderRoutes = require("./routes/order.routes");
const { startChainListener } = require("./workers/chainListener");
const { startAutoKeeper } = require("./workers/autoKeeper");

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

app.get("/health", (req, res) => {
  res.json({ status: "OK", service: "payment-gateway-api" });
});

app.use("/api/merchants", merchantRoutes);
app.use("/api/checkout", checkoutRoutes);
app.use("/api/orders", orderRoutes);

app.listen(PORT, () => {
  console.log(`=== Payment Gateway API berjalan di http://localhost:${PORT} ===`);
  startChainListener();
  startAutoKeeper();
});