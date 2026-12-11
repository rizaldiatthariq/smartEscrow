const express = require("express");
const cors = require("cors");
const trackRoutes = require("./routes/track-routes");
const simulatorRoutes = require("./routes/simulator-routers");

const app = express();
const PORT = 4001;

app.use(cors());
app.use(express.json());

// Endpoint untuk booking & tracking resi
app.use("/v1/shipments", trackRoutes);

// Endpoint khusus simulator scan kurir (SHIPPED / DELIVERED)
app.use("/v1/simulator", simulatorRoutes);

app.listen(PORT, () => {
  console.log(`=== Courier Dummy API berjalan di http://localhost:${PORT} ===`);
});