const hre = require("hardhat");
require("dotenv").config();

// Alamat resmi Chainlink ETH/USD Aggregator di Ethereum Sepolia
const SEPOLIA_CHAINLINK_ETH_USD = "0x694AA1769357215DE4FAC081bf1f309aDC325306";
// Gunakan kembali EscrowNFT yang sudah sukses ter-deploy di Sepolia
const EXISTING_ESCROW_NFT = "0x92be71b344615B7c5ecf1f76092900493999224C";

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const sellerAddress = process.env.SELLER_ADDRESS || "";
  const balance = await hre.ethers.provider.getBalance(deployer.address);

  console.log("=== DEPLOY SMARTESCROW KE ETHEREUM SEPOLIA ===");
  console.log("Deployer / Gateway / Treasury :", deployer.address);
  console.log("Saldo Deployer                :", hre.ethers.formatEther(balance), "ETH");
  console.log("EscrowNFT (Existing)          :", EXISTING_ESCROW_NFT);
  console.log("Seller Wallet (.env)          :", sellerAddress || "(Belum diset)");

  // 4 argumen sesuai urutan constructor SmartEscrow.sol:
  // (_escrowNFT, _priceFeed, _gatewayOperator, _treasury)
  const constructorArgs = [
    EXISTING_ESCROW_NFT,
    SEPOLIA_CHAINLINK_ETH_USD,
    deployer.address,
    deployer.address,
  ];

  // 1. Deploy SmartEscrow
  console.log("\n1. Deploying SmartEscrow...");
  const SmartEscrow = await hre.ethers.getContractFactory("SmartEscrow");
  const smartEscrow = await SmartEscrow.deploy(...constructorArgs);
  await smartEscrow.waitForDeployment();
  const escrowAddress = await smartEscrow.getAddress();
  console.log("   [OK] SmartEscrow deployed ke:", escrowAddress);

  // 2. Hubungkan EscrowNFT ke SmartEscrow
  console.log("2. Menghubungkan EscrowNFT.setEscrowContract...");
  const escrowNFT = await hre.ethers.getContractAt("EscrowNFT", EXISTING_ESCROW_NFT);
  const tx = await escrowNFT.setEscrowContract(escrowAddress);
  await tx.wait(5); // Tunggu 5 konfirmasi blok agar Etherscan siap memverifikasi
  console.log("   [OK] Koneksi EscrowNFT <-> SmartEscrow selesai!");

  // 3. Auto-Verify Source Code di Etherscan Sepolia
  console.log("\n3. Memverifikasi source code di Etherscan Sepolia...");
  try {
    await hre.run("verify:verify", {
      address: EXISTING_ESCROW_NFT,
      constructorArguments: [],
    });
    console.log("   [OK] EscrowNFT terverifikasi di Etherscan!");
  } catch (err) {
    console.log("   [INFO] EscrowNFT verify:", err.message);
  }

  try {
    await hre.run("verify:verify", {
      address: escrowAddress,
      constructorArguments: constructorArgs,
    });
    console.log("   [OK] SmartEscrow terverifikasi di Etherscan!");
  } catch (err) {
    console.log("   [INFO] SmartEscrow verify:", err.message);
  }

  // 4. Cetak Konfigurasi Siap-Tempel
  console.log("\n=======================================================");
  console.log("SALIN KE payment-gateway-api/.env :");
  console.log(`RPC_URL="${process.env.SEPOLIA_RPC_URL}"`);
  console.log(`GATEWAY_PRIVATE_KEY="${process.env.PRIVATE_KEY || ""}"`);
  console.log(`SMART_ESCROW_ADDRESS="${escrowAddress}"`);
  console.log(`ESCROW_NFT_ADDRESS="${EXISTING_ESCROW_NFT}"`);
  console.log("\nSALIN KE web-dahsboard/.env :");
  console.log(`NEXT_PUBLIC_RPC_URL=${process.env.SEPOLIA_RPC_URL}`);
  console.log(`NEXT_PUBLIC_SMART_ESCROW_ADDRESS=${escrowAddress}`);
  console.log(`NEXT_PUBLIC_ESCROW_NFT_ADDRESS=${EXISTING_ESCROW_NFT}`);
  if (sellerAddress) {
    console.log(`NEXT_PUBLIC_DEFAULT_SELLER_ADDRESS=${sellerAddress}`);
  }
  console.log("=======================================================");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});