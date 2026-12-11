const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer, sellerAccount, buyerAccount, gatewayOperator, treasury] =
    await hre.ethers.getSigners();

  console.log("=== Memulai Deployment SmartEscrow Ecosystem ===");
  console.log("Deployer         :", deployer.address);
  console.log("Gateway Operator :", gatewayOperator.address);
  console.log("Treasury         :", treasury.address);

  // 1. Deploy Mock Chainlink ETH/USD Price Feed ($3,000.00 dengan 8 desimal)
  const INITIAL_ETH_PRICE = 3000n * 10n ** 8n; // 300000000000
  const MockV3Aggregator = await hre.ethers.getContractFactory("MockV3Aggregator");
  const priceFeed = await MockV3Aggregator.deploy(8, INITIAL_ETH_PRICE);
  await priceFeed.waitForDeployment();
  const priceFeedAddr = await priceFeed.getAddress();
  console.log("\n[1/3] MockV3Aggregator (ETH/USD = $3,000) deployed to:", priceFeedAddr);

  // 2. Deploy EscrowNFT
  const EscrowNFT = await hre.ethers.getContractFactory("EscrowNFT");
  const escrowNFT = await EscrowNFT.deploy();
  await escrowNFT.waitForDeployment();
  const escrowNFTAddr = await escrowNFT.getAddress();
  console.log("[2/3] EscrowNFT deployed to:", escrowNFTAddr);

  // 3. Deploy SmartEscrow
  const SmartEscrow = await hre.ethers.getContractFactory("SmartEscrow");
  const smartEscrow = await SmartEscrow.deploy(
    escrowNFTAddr,
    priceFeedAddr,
    gatewayOperator.address,
    treasury.address
  );
  await smartEscrow.waitForDeployment();
  const smartEscrowAddr = await smartEscrow.getAddress();
  console.log("[3/3] SmartEscrow deployed to:", smartEscrowAddr);

  // 4. Hubungkan EscrowNFT <-> SmartEscrow
  const linkTx = await escrowNFT.setEscrowContract(smartEscrowAddr);
  await linkTx.wait();
  console.log("\n[OK] EscrowNFT berhasil dihubungkan ke SmartEscrow!");

  // 5. Tes Pengecekan Kurs Live via getDepositQuote ($100.00, FeePayer = BUYER)
  const itemPriceUsdCents = 10000n; // $100.00
  const [baseEthWei, bufferEthWei, feeEthWei, totalBuyerWei] =
    await smartEscrow.getDepositQuote(sellerAccount.address, itemPriceUsdCents, 0);

  console.log("\n=== Simulasi Cek Kurs Checkout ($100.00 @ 1 ETH = $3,000) ===");
  console.log("Pokok Barang     :", hre.ethers.formatEther(baseEthWei), "ETH");
  console.log("Buffer 10%       :", hre.ethers.formatEther(bufferEthWei), "ETH");
  console.log("Hybrid Fee       :", hre.ethers.formatEther(feeEthWei), "ETH");
  console.log("Total Bayar Buyer:", hre.ethers.formatEther(totalBuyerWei), "ETH");

  // 6. Export alamat kontrak untuk dipakai Gateway API & Dashboard
  const deploymentInfo = {
    network: hre.network.name,
    chainId: Number((await hre.ethers.provider.getNetwork()).chainId),
    contracts: {
      MockV3Aggregator: priceFeedAddr,
      EscrowNFT: escrowNFTAddr,
      SmartEscrow: smartEscrowAddr,
    },
    accounts: {
      deployer: deployer.address,
      gatewayOperator: gatewayOperator.address,
      treasury: treasury.address,
      sampleSeller: sellerAccount.address,
      sampleBuyer: buyerAccount.address,
    },
  };

  const outPath = path.join(__dirname, "..", "deployed-addresses.json");
  fs.writeFileSync(outPath, JSON.stringify(deploymentInfo, null, 2));
  console.log("\n[SAVED] Alamat kontrak tersimpan di:", outPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});