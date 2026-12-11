// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";
import "./EscrowNFT.sol";

/**
 * @title SmartEscrow
 * @notice Kontrak brankas Payment Gateway Web3 dengan alur 6 Fase:
 *         1. Pre-Invoice Quote via Chainlink Data Feed (ETH/USD)
 *         2. Deposit ETH + Cadangan Volatilitas 10% & Mint NFT Resi (LOCKED)
 *         3. Auto-Waybill Assignment oleh Gateway API (AWAITING_PICKUP)
 *         4. Tracking Update dari Ekspedisi/Oracle (SHIPPED -> DELIVERED)
 *         5. Masa Sanggah 48 Jam (Hold Window) & Dispute
 *         6. Finalize Order: Pencairan ke Seller, Refund Sisa 10% ke Buyer, Mint Warranty & Update Seller Badge
 */
contract SmartEscrow is Ownable, ReentrancyGuard {
    enum OrderStatus {
        LOCKED,          // Fase 2: Dana terkunci, menunggu kode booking kurir dari Gateway
        AWAITING_PICKUP, // Fase 3: Kode booking terbit, menunggu Seller serahkan paket
        SHIPPED,         // Fase 4: Kurir scan paket (In Transit)
        DELIVERED,       // Fase 5: Paket tiba, masa sanggah 48 jam aktif
        DISPUTED,        // Fase 5: Buyer mengajukan komplain dalam masa 48 jam
        COMPLETED,       // Fase 6: Dana cair & NFT Garansi/Badge terbit
        REFUNDED         // Fase 6 (Alternatif): Dana dikembalikan penuh ke Buyer
    }

    enum FeePayer {
        BUYER,
        SELLER,
        SPLIT
    }

    struct EscrowOrder {
        uint256 escrowId;
        address buyer;
        address seller;
        uint256 usdAmountCents;     // Harga barang dalam sen USD ($100.00 = 10000)
        uint256 lockedWei;          // Total ETH (wei) yang disetor Buyer
        uint256 feeWei;             // Biaya layanan gateway dalam wei
        uint64 warrantyDuration;    // Durasi garansi dalam detik (misal 30 hari = 2592000)
        uint64 deliveredAt;         // Timestamp saat status menjadi DELIVERED
        uint256 receiptTokenId;     // ID NFT Resi milik Buyer
        string courier;
        string awb;
        FeePayer feePayer;
        OrderStatus status;
    }

    uint256 public constant HOLD_WINDOW = 48 hours;
    uint256 public constant VOLATILITY_BUFFER_BPS = 1000; // 10% cadangan fluktuasi kurs ETH
    uint256 public constant BPS_DENOMINATOR = 10000;

    EscrowNFT public immutable escrowNFT;
    AggregatorV3Interface public priceFeed;
    address public gatewayOperator; // Alamat wallet backend 3-payment-gateway-api
    address public treasury;        // Dompet penerima Hybrid Fee platform

    uint256 public nextEscrowId = 1;
    mapping(uint256 => EscrowOrder) public orders;

    // Events untuk didengar oleh 3-payment-gateway-api & 4-web-dashboard
    event EscrowCreated(
        uint256 indexed escrowId,
        address indexed buyer,
        address indexed seller,
        uint256 usdAmountCents,
        string courier,
        uint256 receiptTokenId
    );
    event WaybillAssigned(uint256 indexed escrowId, string courier, string awb);
    event OrderShipped(uint256 indexed escrowId, string awb, uint256 timestamp);
    event OrderDeliveredHolding(uint256 indexed escrowId, uint256 holdEndsAt);
    event DisputeRaised(uint256 indexed escrowId, address indexed buyer, string reason);
    event OrderFinalized(
        uint256 indexed escrowId,
        uint256 sellerPayoutWei,
        uint256 buyerRefundWei,
        uint256 warrantyTokenId,
        uint256 sellerBadgeTokenId
    );
    event OrderRefunded(uint256 indexed escrowId, address indexed buyer, uint256 refundWei);
    event GatewayOperatorUpdated(address indexed newOperator);

    modifier onlyGatewayOperator() {
        require(msg.sender == gatewayOperator || msg.sender == owner(), "SmartEscrow: not authorized operator");
        _;
    }

    constructor(
        address _escrowNFT,
        address _priceFeed,
        address _gatewayOperator,
        address _treasury
    ) Ownable(msg.sender) {
        require(_escrowNFT != address(0) && _priceFeed != address(0), "SmartEscrow: zero address");
        require(_gatewayOperator != address(0) && _treasury != address(0), "SmartEscrow: zero address");

        escrowNFT = EscrowNFT(_escrowNFT);
        priceFeed = AggregatorV3Interface(_priceFeed);
        gatewayOperator = _gatewayOperator;
        treasury = _treasury;
    }

    function setGatewayOperator(address _newOperator) external onlyOwner {
        require(_newOperator != address(0), "SmartEscrow: zero address");
        gatewayOperator = _newOperator;
        emit GatewayOperatorUpdated(_newOperator);
    }

    // =========================================================================
    // FASE 1: PRE-INVOICE QUOTE (DIBACA CHECKOUT UI TANPA GAS)
    // =========================================================================

    /**
     * @notice Menghitung rincian ETH yang harus dibayar Buyer saat Checkout berdasarkan kurs Chainlink.
     * @return baseEthWei     Nilai pokok barang dalam wei
     * @return bufferEthWei   Cadangan volatilitas 10% dalam wei (dikembalikan jika kurs stabil)
     * @return feeEthWei      Total Hybrid Fee platform dalam wei
     * @return totalBuyerWei  Total ETH yang harus dikirim Buyer saat deposit()
     */
    function getDepositQuote(
        address _seller,
        uint256 _usdAmountCents,
        FeePayer _feePayer
    )
        public
        view
        returns (
            uint256 baseEthWei,
            uint256 bufferEthWei,
            uint256 feeEthWei,
            uint256 totalBuyerWei
        )
    {
        require(_usdAmountCents > 0, "SmartEscrow: invalid USD amount");

        uint256 ethPriceUsdCents = _getLatestEthPriceCents();
        baseEthWei = (_usdAmountCents * 1e18) / ethPriceUsdCents;
        bufferEthWei = (baseEthWei * VOLATILITY_BUFFER_BPS) / BPS_DENOMINATOR;

        uint256 feeUsdCents = _calculateHybridFeeCents(_seller, _usdAmountCents);
        feeEthWei = (feeUsdCents * 1e18) / ethPriceUsdCents;

        uint256 buyerFeeShare = 0;
        if (_feePayer == FeePayer.BUYER) {
            buyerFeeShare = feeEthWei;
        } else if (_feePayer == FeePayer.SPLIT) {
            buyerFeeShare = feeEthWei / 2;
        }

        totalBuyerWei = baseEthWei + bufferEthWei + buyerFeeShare;
    }

    // =========================================================================
    // FASE 2: DEPOSIT & CETAK NFT RESI (STATUS: LOCKED)
    // =========================================================================

    function deposit(
        address _seller,
        uint256 _usdAmountCents,
        string calldata _courier,
        uint64 _warrantyDuration,
        FeePayer _feePayer
    ) external payable nonReentrant returns (uint256 escrowId) {
        require(_seller != address(0) && _seller != msg.sender, "SmartEscrow: invalid seller");
        require(bytes(_courier).length > 0, "SmartEscrow: empty courier");

        (, , uint256 feeEthWei, uint256 requiredBuyerWei) = getDepositQuote(
            _seller,
            _usdAmountCents,
            _feePayer
        );
        require(msg.value >= requiredBuyerWei, "SmartEscrow: insufficient ETH sent");

        escrowId = nextEscrowId++;

        // Cetak NFT Resi dengan status awal LOCKED ke wallet Buyer
        uint256 receiptTokenId = escrowNFT.mintReceipt(
            msg.sender,
            escrowId,
            _seller,
            _usdAmountCents,
            _courier
        );

        orders[escrowId] = EscrowOrder({
            escrowId: escrowId,
            buyer: msg.sender,
            seller: _seller,
            usdAmountCents: _usdAmountCents,
            lockedWei: msg.value,
            feeWei: feeEthWei,
            warrantyDuration: _warrantyDuration,
            deliveredAt: 0,
            receiptTokenId: receiptTokenId,
            courier: _courier,
            awb: "",
            feePayer: _feePayer,
            status: OrderStatus.LOCKED
        });

        // Siarkan pengumuman agar 3-payment-gateway-api langsung memesan kode booking kurir
        emit EscrowCreated(
            escrowId,
            msg.sender,
            _seller,
            _usdAmountCents,
            _courier,
            receiptTokenId
        );
    }

    // =========================================================================
    // FASE 3: AUTO-WAYBILL ASSIGNMENT OLEH GATEWAY API (STATUS: AWAITING_PICKUP)
    // =========================================================================

    function assignWaybill(
        uint256 _escrowId,
        string calldata _awb
    ) external onlyGatewayOperator {
        EscrowOrder storage order = orders[_escrowId];
        require(order.status == OrderStatus.LOCKED, "SmartEscrow: order not in LOCKED state");
        require(bytes(_awb).length > 0, "SmartEscrow: empty AWB");

        order.awb = _awb;
        order.status = OrderStatus.AWAITING_PICKUP;

        escrowNFT.assignWaybill(order.receiptTokenId, _awb);
        emit WaybillAssigned(_escrowId, order.courier, _awb);
    }

    // =========================================================================
    // FASE 4: KURIR SCAN PAKET DIKIRIM (STATUS: SHIPPED)
    // =========================================================================

    function markShipped(uint256 _escrowId) external onlyGatewayOperator {
        EscrowOrder storage order = orders[_escrowId];
        require(order.status == OrderStatus.AWAITING_PICKUP, "SmartEscrow: order not awaiting pickup");

        order.status = OrderStatus.SHIPPED;
        escrowNFT.updateReceiptStatus(order.receiptTokenId, EscrowNFT.ReceiptStatus.SHIPPED);

        emit OrderShipped(_escrowId, order.awb, block.timestamp);
    }

    // =========================================================================
    // FASE 5: PAKET TIBA & MASA SANGGAH 48 JAM (STATUS: DELIVERED / DISPUTED)
    // =========================================================================

    function markDelivered(uint256 _escrowId) external onlyGatewayOperator {
        EscrowOrder storage order = orders[_escrowId];
        require(order.status == OrderStatus.SHIPPED, "SmartEscrow: order not in transit");

        order.status = OrderStatus.DELIVERED;
        order.deliveredAt = uint64(block.timestamp);

        escrowNFT.updateReceiptStatus(order.receiptTokenId, EscrowNFT.ReceiptStatus.DELIVERED);
        emit OrderDeliveredHolding(_escrowId, block.timestamp + HOLD_WINDOW);
    }

    function raiseDispute(uint256 _escrowId, string calldata _reason) external {
        EscrowOrder storage order = orders[_escrowId];
        address currentReceiptHolder = escrowNFT.ownerOf(order.receiptTokenId);

        require(msg.sender == currentReceiptHolder, "SmartEscrow: only receipt holder can dispute");
        require(order.status == OrderStatus.DELIVERED, "SmartEscrow: not in 48h hold window");
        require(block.timestamp <= order.deliveredAt + HOLD_WINDOW, "SmartEscrow: 48h hold window expired");

        order.status = OrderStatus.DISPUTED;
        emit DisputeRaised(_escrowId, msg.sender, _reason);
    }

    // =========================================================================
    // FASE 6: PENCAIRAN DANA, REFUND BUFFER 10%, & TERBIT NFT GARANSI / BADGE
    // =========================================================================

    /**
     * @notice Menyelesaikan pesanan:
     *         - Pemegang NFT Resi bisa konfirmasi langsung kapan saja setelah DELIVERED.
     *         - Siapa saja (Gateway/Seller) bisa memicu pencairan otomatis setelah 48 jam berlalu tanpa dispute.
     */
    function finalizeOrder(uint256 _escrowId) external nonReentrant {
        EscrowOrder storage order = orders[_escrowId];
        require(order.status == OrderStatus.DELIVERED, "SmartEscrow: order not ready to finalize");

        address currentReceiptHolder = escrowNFT.ownerOf(order.receiptTokenId);
        bool isHolder = (msg.sender == currentReceiptHolder);
        bool isHoldExpired = (block.timestamp > order.deliveredAt + HOLD_WINDOW);

        require(isHolder || isHoldExpired, "SmartEscrow: 48h hold window still active");

        order.status = OrderStatus.COMPLETED;

        // Hitung nilai pokok USD dalam ETH sesuai kurs aktual saat pencairan
        uint256 ethPriceUsdCents = _getLatestEthPriceCents();
        uint256 currentBaseEthWei = (order.usdAmountCents * 1e18) / ethPriceUsdCents;

        // Tentukan porsi fee yang ditanggung Seller
        uint256 sellerFeeShare = 0;
        if (order.feePayer == FeePayer.SELLER) {
            sellerFeeShare = order.feeWei;
        } else if (order.feePayer == FeePayer.SPLIT) {
            sellerFeeShare = order.feeWei / 2;
        }

        // Pastikan total distribusi tidak pernah melebihi dana terkunci
        uint256 maxDistributable = order.lockedWei > order.feeWei ? order.lockedWei - order.feeWei : 0;
        uint256 grossSellerWei = currentBaseEthWei > maxDistributable ? maxDistributable : currentBaseEthWei;
        uint256 sellerPayoutWei = grossSellerWei > sellerFeeShare ? grossSellerWei - sellerFeeShare : 0;
        uint256 buyerRefundWei = order.lockedWei - order.feeWei - sellerPayoutWei;

        // Terbitkan NFT Garansi ke pemegang NFT Resi & naikkan NFT Badge Seller
        (uint256 warrantyId, uint256 badgeId) = escrowNFT.finalizeEscrowNFTs(
            _escrowId,
            order.receiptTokenId,
            order.seller,
            order.warrantyDuration
        );

        // Transfer dana on-chain
        if (order.feeWei > 0) {
            _safeTransferETH(treasury, order.feeWei);
        }
        if (sellerPayoutWei > 0) {
            _safeTransferETH(order.seller, sellerPayoutWei);
        }
        if (buyerRefundWei > 0) {
            _safeTransferETH(currentReceiptHolder, buyerRefundWei);
        }

        emit OrderFinalized(_escrowId, sellerPayoutWei, buyerRefundWei, warrantyId, badgeId);
    }

    /**
     * @notice Penyelesaian sengketa (Dispute) atau pembatalan jika Seller gagal kirim paket.
     */
    function resolveDispute(uint256 _escrowId, bool _refundToBuyer) external onlyGatewayOperator nonReentrant {
        EscrowOrder storage order = orders[_escrowId];
        require(
            order.status == OrderStatus.DISPUTED ||
            order.status == OrderStatus.LOCKED ||
            order.status == OrderStatus.AWAITING_PICKUP,
            "SmartEscrow: cannot refund at current status"
        );

        address currentReceiptHolder = escrowNFT.ownerOf(order.receiptTokenId);

        if (_refundToBuyer) {
            order.status = OrderStatus.REFUNDED;
            escrowNFT.updateReceiptStatus(order.receiptTokenId, EscrowNFT.ReceiptStatus.REFUNDED);

            uint256 refundAmount = order.lockedWei;
            _safeTransferETH(currentReceiptHolder, refundAmount);

            emit OrderRefunded(_escrowId, currentReceiptHolder, refundAmount);
        } else {
            // Jika komplain ditolak, kembalikan ke alur pencairan Seller
            order.status = OrderStatus.DELIVERED;
            order.deliveredAt = uint64(block.timestamp - HOLD_WINDOW - 1);
        }
    }

    // =========================================================================
    // INTERNAL HELPERS (CHAINLINK PRICE FEED & HYBRID FEE TIERS)
    // =========================================================================

    function _getLatestEthPriceCents() internal view returns (uint256) {
        (, int256 price, , , ) = priceFeed.latestRoundData();
        require(price > 0, "SmartEscrow: invalid Chainlink price");
        // Chainlink ETH/USD memiliki 8 desimal (misal $3000.00 = 300000000000).
        // Bagi 1e6 untuk mendapatkan sen USD (300000 = $3000.00).
        return uint256(price) / 1e6;
    }

    function _calculateHybridFeeCents(address _seller, uint256 _usdAmountCents) internal view returns (uint256) {
        uint8 tier = escrowNFT.getSellerTier(_seller);

        // Tier 1 (Bronze): $0.50 + 1.50%
        uint256 fixedCents = 50;
        uint256 bps = 150;

        if (tier == 2) {
            // Tier 2 (Silver): $0.35 + 1.25%
            fixedCents = 35;
            bps = 125;
        } else if (tier == 3) {
            // Tier 3 (Gold): $0.25 + 1.00%
            fixedCents = 25;
            bps = 100;
        }

        uint256 variableCents = (_usdAmountCents * bps) / BPS_DENOMINATOR;
        return fixedCents + variableCents;
    }

    function _safeTransferETH(address _to, uint256 _amount) internal {
        (bool success, ) = payable(_to).call{value: _amount}("");
        require(success, "SmartEscrow: ETH transfer failed");
    }
}