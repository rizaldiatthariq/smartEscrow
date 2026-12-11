# Web3 Smart Escrow Payment Gateway

Sistem **Payment Gateway terdesentralisasi berbasis Escrow** yang berjalan di jaringan **Ethereum Sepolia**, dilengkapi integrasi Oracle harga real-time, bukti transaksi **Dynamic On-Chain SVG NFT Receipt**, serta sinkronisasi otomatis dengan layanan logistik/kurir.

## Fitur Utama

* **Decentralized Escrow (`SmartEscrow.sol`):** Mengunci dana pembayaran (ETH) pembeli di dalam Smart Contract hingga barang dikonfirmasi diterima oleh pembeli atau masa tunggu pengiriman selesai.
* **Chainlink ETH/USD Price Feed & Volatility Buffer:** Mengonversi harga produk berbasis USD ke ETH secara real-time dengan perlindungan cadangan volatilitas 10% (sisa dana otomatis dikembalikan ke pembeli saat transaksi selesai).
* **Dynamic NFT Receipt (`EscrowNFT.sol`):** Otomatis mencetak bukti transaksi berbentuk NFT dengan metadata SVG *on-chain* yang status visualnya berubah secara dinamis mengikuti progres pengiriman (`PAID` → `SHIPPED` → `DELIVERED` → `COMPLETED`).
* **Automated Logistics Sync & Event Listener:** Layanan backend secara otomatis mendengarkan *event* dari blockchain Sepolia, menerbitkan nomor resi (AWB) melalui Courier API, dan memperbarui status pengiriman ke Smart Contract.
* **Multi-Role Web3 Dashboard:** Antarmuka terpadu untuk **Merchant/Seller** (pembuatan sesi checkout & API key), **Buyer** (pembayaran MetaMask & konfirmasi penerimaan), **Courier Panel** (simulasi pemindaian resi), serta **Live Monitor**.

## Arsitektur Proyek

```text
smart-contract-escrow/
├── smart-contracts/       # Smart Contract Solidity (SmartEscrow & EscrowNFT) + skrip deploy Hardhat
├── courier-dummy-api/     # Simulasi REST API layanan ekspedisi/kurir & generator nomor resi (Port 4001)
├── payment-gateway-api/   # Backend Express, Prisma ORM (SQLite), & Blockchain Event Listener (Port 4000)
└── web-dahsboard/           # Frontend Next.js, Tailwind CSS, Wagmi, & Viem (Port 3000)