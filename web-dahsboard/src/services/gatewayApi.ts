const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_API_URL || "http://localhost:4000";
const COURIER_URL = process.env.NEXT_PUBLIC_COURIER_API_URL || "http://localhost:4001";

export async function registerMerchant(name: string, walletAddress: string) {
  const res = await fetch(`${GATEWAY_URL}/api/merchants/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, walletAddress }),
  });
  return res.json();
}

export async function createCheckoutSession(
  apiKey: string,
  payload: { itemName: string; usdAmountCents: number; courier: string }
) {
  const res = await fetch(`${GATEWAY_URL}/api/checkout/session`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function fetchOrders() {
  const res = await fetch(`${GATEWAY_URL}/api/orders`, { cache: "no-store" });
  return res.json();
}

export async function fetchOrderById(id: string) {
  const res = await fetch(`${GATEWAY_URL}/api/orders/${id}`, { cache: "no-store" });
  return res.json();
}

export async function fetchAllShipments() {
  const res = await fetch(`${COURIER_URL}/v1/shipments`, { cache: "no-store" });
  return res.json();
}

export async function simulateCourierScan(awb: string, status: "SHIPPED" | "DELIVERED") {
  const res = await fetch(`${COURIER_URL}/v1/simulator/${awb}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  return res.json();
}