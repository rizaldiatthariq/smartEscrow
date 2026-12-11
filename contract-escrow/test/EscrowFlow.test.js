const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("SmartEscrow End-to-End (Fase 1 - Fase 6)", function () {
  let priceFeed, escrowNFT, smartEscrow;
  let owner, seller, buyer, otherUser, gatewayOperator, treasury;

  const INITIAL_ETH_PRICE = 3000n * 10n ** 8n; // $3,000.00 (8 desimal Chainlink)
  const ITEM_PRICE_CENTS = 10000n; // $100.00
  const WARRANTY_30_DAYS = 30n * 24n * 60n * 60n;

  beforeEach(async function () {
    [owner, seller, buyer, otherUser, gatewayOperator, treasury] =
      await ethers.getSigners();

    // Deploy Mock Chainlink Price Feed
    const MockV3Aggregator = await ethers.getContractFactory("MockV3Aggregator");
    priceFeed = await MockV3Aggregator.deploy(8, INITIAL_ETH_PRICE);

    // Deploy EscrowNFT & SmartEscrow
    const EscrowNFT = await ethers.getContractFactory("EscrowNFT");
    escrowNFT = await EscrowNFT.deploy();

    const SmartEscrow = await ethers.getContractFactory("SmartEscrow");
    smartEscrow = await SmartEscrow.deploy(
      await escrowNFT.getAddress(),
      await priceFeed.getAddress(),
      gatewayOperator.address,
      treasury.address
    );

    // Hubungkan EscrowNFT ke SmartEscrow
    await escrowNFT.setEscrowContract(await smartEscrow.getAddress());
  });

  it("Fase 1 & 2: Cek kurs ETH/USD, deposit ETH, dan cetak NFT Resi (LOCKED)", async function () {
    // Fase 1: Cek quote checkout ($100 @ $3000/ETH, FeePayer = BUYER (0))
    const [baseEthWei, bufferEthWei, feeEthWei, totalBuyerWei] =
      await smartEscrow.getDepositQuote(seller.address, ITEM_PRICE_CENTS, 0);

    expect(baseEthWei).to.be.gt(0n);
    expect(bufferEthWei).to.equal(baseEthWei / 10n); // Cadangan 10%
    expect(totalBuyerWei).to.equal(baseEthWei + bufferEthWei + feeEthWei);

    // Fase 2: Buyer deposit & menerima NFT Resi Token #1
    await expect(
      smartEscrow
        .connect(buyer)
        .deposit(seller.address, ITEM_PRICE_CENTS, "JNE", WARRANTY_30_DAYS, 0, {
          value: totalBuyerWei,
        })
    )
      .to.emit(smartEscrow, "EscrowCreated")
      .withArgs(1n, buyer.address, seller.address, ITEM_PRICE_CENTS, "JNE", 1n);

    expect(await escrowNFT.ownerOf(1n)).to.equal(buyer.address);
    const receipt = await escrowNFT.receipts(1n);
    expect(receipt.status).to.equal(0n); // 0 = LOCKED
    expect(receipt.awb).to.equal("");
  });

  it("Fase 3, 4, 5 & 6: Alur lengkap Auto-Waybill, Pengiriman, 48h Hold, hingga Finalize & NFT Garansi/Badge", async function () {
    const [, , , totalBuyerWei] = await smartEscrow.getDepositQuote(
      seller.address,
      ITEM_PRICE_CENTS,
      0
    );

    // Fase 2: Deposit
    await smartEscrow
      .connect(buyer)
      .deposit(seller.address, ITEM_PRICE_CENTS, "JNE", WARRANTY_30_DAYS, 0, {
        value: totalBuyerWei,
      });

    // Fase 3: Gateway menyuntikkan kode booking kurir otomatis (0 gas untuk Seller)
    await expect(
      smartEscrow.connect(gatewayOperator).assignWaybill(1n, "JNE-99887766")
    )
      .to.emit(smartEscrow, "WaybillAssigned")
      .withArgs(1n, "JNE", "JNE-99887766");

    let receipt = await escrowNFT.receipts(1n);
    expect(receipt.awb).to.equal("JNE-99887766");
    expect(receipt.status).to.equal(1n); // 1 = AWAITING_PICKUP

    // Fase 4: Kurir scan paket dikirim (SHIPPED)
    await expect(smartEscrow.connect(gatewayOperator).markShipped(1n)).to.emit(
      smartEscrow,
      "OrderShipped"
    );

    // Fase 5: Paket tiba (DELIVERED), masa sanggah 48 jam mulai
    await expect(smartEscrow.connect(gatewayOperator).markDelivered(1n)).to.emit(
      smartEscrow,
      "OrderDeliveredHolding"
    );

    // Sebelum 48 jam habis, pihak lain tidak bisa memaksa finalize
    await expect(
      smartEscrow.connect(otherUser).finalizeOrder(1n)
    ).to.be.revertedWith("SmartEscrow: 48h hold window still active");

    // Majukan waktu blockchain sebanyak 48 jam + 1 detik
    await time.increase(48 * 60 * 60 + 1);

    const sellerBalanceBefore = await ethers.provider.getBalance(seller.address);
    const buyerBalanceBefore = await ethers.provider.getBalance(buyer.address);

    // Fase 6: Selesaikan pesanan -> cair ke Seller, refund buffer 10% ke Buyer, terbit NFT Garansi & Badge
    await expect(smartEscrow.connect(gatewayOperator).finalizeOrder(1n)).to.emit(
      smartEscrow,
      "OrderFinalized"
    );

    const sellerBalanceAfter = await ethers.provider.getBalance(seller.address);
    const buyerBalanceAfter = await ethers.provider.getBalance(buyer.address);

    expect(sellerBalanceAfter).to.be.gt(sellerBalanceBefore); // Seller menerima pokok USD
    expect(buyerBalanceAfter).to.be.gt(buyerBalanceBefore); // Buyer menerima refund cadangan 10%

    // Cek NFT Garansi (Token #2) terbit ke Buyer & bersifat Soulbound
    expect(await escrowNFT.ownerOf(2n)).to.equal(buyer.address);
    expect(await escrowNFT.isWarrantyValid(2n)).to.equal(true);
    await expect(
      escrowNFT.connect(buyer).transferFrom(buyer.address, otherUser.address, 2n)
    ).to.be.revertedWith("EscrowNFT: Soulbound token cannot be transferred");

    // Cek NFT Badge Seller (Token #3) terbit ke Seller & bersifat Soulbound
    expect(await escrowNFT.ownerOf(3n)).to.equal(seller.address);
    const badge = await escrowNFT.badges(3n);
    expect(badge.completedOrders).to.equal(1n);
    expect(badge.tier).to.equal(1n); // Bronze
  });

  it("Fase 5 (Dispute): Buyer mengajukan komplain dalam 48 jam & dana di-refund penuh", async function () {
    const [, , , totalBuyerWei] = await smartEscrow.getDepositQuote(
      seller.address,
      ITEM_PRICE_CENTS,
      0
    );

    await smartEscrow
      .connect(buyer)
      .deposit(seller.address, ITEM_PRICE_CENTS, "JNT", WARRANTY_30_DAYS, 0, {
        value: totalBuyerWei,
      });

    await smartEscrow.connect(gatewayOperator).assignWaybill(1n, "JNT-123456");
    await smartEscrow.connect(gatewayOperator).markShipped(1n);
    await smartEscrow.connect(gatewayOperator).markDelivered(1n);

    // Buyer ajukan komplain dalam 48 jam
    await expect(
      smartEscrow.connect(buyer).raiseDispute(1n, "Barang pecah saat diterima")
    )
      .to.emit(smartEscrow, "DisputeRaised")
      .withArgs(1n, buyer.address, "Barang pecah saat diterima");

    const buyerBalanceBefore = await ethers.provider.getBalance(buyer.address);

    // Gateway menyelesaikan dispute dengan mengembalikan 100% dana ke Buyer
    await expect(smartEscrow.connect(gatewayOperator).resolveDispute(1n, true))
      .to.emit(smartEscrow, "OrderRefunded")
      .withArgs(1n, buyer.address, totalBuyerWei);

    const buyerBalanceAfter = await ethers.provider.getBalance(buyer.address);
    expect(buyerBalanceAfter - buyerBalanceBefore).to.equal(totalBuyerWei);
  });
});