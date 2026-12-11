// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Strings.sol";
import "@openzeppelin/contracts/utils/Base64.sol";

/**
 * @title EscrowNFT
 * @notice Mengelola 3 jenis NFT dalam sistem SmartEscrow:
 *         1. RECEIPT      : Bukti transaksi & resi otomatis ekspedisi untuk Buyer (Transferable).
 *         2. WARRANTY     : Sertifikat garansi resmi untuk Buyer setelah order selesai (Soulbound).
 *         3. SELLER_BADGE : Lencana reputasi & penentu diskon hybrid fee untuk Seller (Soulbound).
 */
contract EscrowNFT is ERC721, Ownable {
    using Strings for uint256;
    using Strings for uint64;
    using Strings for uint8;

    enum TokenType {
        RECEIPT,
        WARRANTY,
        SELLER_BADGE
    }

    enum ReceiptStatus {
        LOCKED,          // Dana sudah masuk brankas, Gateway sedang memesan resi ke ekspedisi
        AWAITING_PICKUP, // Kode booking ekspedisi terbit, menunggu Seller serahkan paket
        SHIPPED,         // Ekspedisi telah scan paket (In Transit)
        DELIVERED,       // Paket tiba di Buyer, masa sanggah 48 jam berjalan
        COMPLETED,       // Dana cair ke Seller, NFT Garansi terbit ke Buyer
        REFUNDED         // Dana dikembalikan ke Buyer (batal / seller telat kirim / dispute)
    }

    struct ReceiptData {
        uint256 escrowId;
        address seller;
        uint256 usdAmountCents;
        string courier;
        string awb;
        uint64 shippedAt;
        ReceiptStatus status;
    }

    struct WarrantyData {
        uint256 escrowId;
        address seller;
        uint64 startAt;
        uint64 expiresAt;
    }

    struct SellerBadgeData {
        uint256 completedOrders;
        uint8 tier; // 1 = Bronze, 2 = Silver, 3 = Gold
    }

    address public escrowContract;
    uint256 public nextTokenId = 1;

    mapping(uint256 => TokenType) public tokenType;
    mapping(uint256 => ReceiptData) public receipts;
    mapping(uint256 => WarrantyData) public warranties;
    mapping(uint256 => SellerBadgeData) public badges;
    mapping(address => uint256) public sellerBadgeTokenId;

    event EscrowContractUpdated(address indexed newEscrowContract);
    event ReceiptMinted(uint256 indexed tokenId, uint256 indexed escrowId, address indexed buyer, string courier);
    event WaybillAssigned(uint256 indexed tokenId, uint256 indexed escrowId, string courier, string awb);
    event ReceiptStatusUpdated(uint256 indexed tokenId, uint256 indexed escrowId, ReceiptStatus newStatus);
    event WarrantyMinted(uint256 indexed tokenId, uint256 indexed escrowId, address indexed buyer, uint64 expiresAt);
    event SellerBadgeUpdated(address indexed seller, uint256 indexed badgeId, uint256 completedOrders, uint8 tier);

    modifier onlyEscrowContract() {
        require(msg.sender == escrowContract, "EscrowNFT: caller is not SmartEscrow");
        _;
    }

    constructor() ERC721("SmartEscrow Credential", "SE-NFT") Ownable(msg.sender) {}

    /// @notice Menghubungkan alamat kontrak SmartEscrow setelah deploy
    function setEscrowContract(address _escrowContract) external onlyOwner {
        require(_escrowContract != address(0), "EscrowNFT: zero address");
        escrowContract = _escrowContract;
        emit EscrowContractUpdated(_escrowContract);
    }

    /// @notice Fase 2: Mencetak NFT Resi saat Buyer deposit (status awal LOCKED, AWB menunggu Gateway)
    function mintReceipt(
        address _buyer,
        uint256 _escrowId,
        address _seller,
        uint256 _usdAmountCents,
        string calldata _courier
    ) external onlyEscrowContract returns (uint256 tokenId) {
        tokenId = nextTokenId++;
        tokenType[tokenId] = TokenType.RECEIPT;

        receipts[tokenId] = ReceiptData({
            escrowId: _escrowId,
            seller: _seller,
            usdAmountCents: _usdAmountCents,
            courier: _courier,
            awb: "",
            shippedAt: 0,
            status: ReceiptStatus.LOCKED
        });

        _safeMint(_buyer, tokenId);
        emit ReceiptMinted(tokenId, _escrowId, _buyer, _courier);
    }

    /// @notice Fase 3: Gateway menyuntikkan kode booking ekspedisi ke NFT Resi Buyer
    function assignWaybill(
        uint256 _receiptTokenId,
        string calldata _awb
    ) external onlyEscrowContract {
        require(bytes(_awb).length > 0, "EscrowNFT: empty waybill");
        ReceiptData storage r = receipts[_receiptTokenId];
        require(r.status == ReceiptStatus.LOCKED, "EscrowNFT: invalid status for waybill");

        r.awb = _awb;
        r.status = ReceiptStatus.AWAITING_PICKUP;

        emit WaybillAssigned(_receiptTokenId, r.escrowId, r.courier, _awb);
        emit ReceiptStatusUpdated(_receiptTokenId, r.escrowId, ReceiptStatus.AWAITING_PICKUP);
    }

    /// @notice Fase 4 & 5: Memperbarui status pengiriman (SHIPPED, DELIVERED, atau REFUNDED)
    function updateReceiptStatus(
        uint256 _receiptTokenId,
        ReceiptStatus _newStatus
    ) external onlyEscrowContract {
        ReceiptData storage r = receipts[_receiptTokenId];
        r.status = _newStatus;

        if (_newStatus == ReceiptStatus.SHIPPED && r.shippedAt == 0) {
            r.shippedAt = uint64(block.timestamp);
        }

        emit ReceiptStatusUpdated(_receiptTokenId, r.escrowId, _newStatus);
    }

    /// @notice Fase 6: Menerbitkan NFT Garansi ke Buyer & menaikkan level NFT Badge Seller
    function finalizeEscrowNFTs(
        uint256 _escrowId,
        uint256 _receiptTokenId,
        address _seller,
        uint64 _warrantyDuration
    ) external onlyEscrowContract returns (uint256 warrantyTokenId, uint256 badgeTokenId) {
        receipts[_receiptTokenId].status = ReceiptStatus.COMPLETED;
        emit ReceiptStatusUpdated(_receiptTokenId, _escrowId, ReceiptStatus.COMPLETED);

        address currentReceiptHolder = ownerOf(_receiptTokenId);
        warrantyTokenId = _mintWarranty(currentReceiptHolder, _escrowId, _seller, _warrantyDuration);
        badgeTokenId = _updateSellerBadge(_seller);
    }

    function _mintWarranty(
        address _to,
        uint256 _escrowId,
        address _seller,
        uint64 _warrantyDuration
    ) internal returns (uint256 tokenId) {
        tokenId = nextTokenId++;
        uint64 start = uint64(block.timestamp);
        uint64 expiry = start + _warrantyDuration;

        tokenType[tokenId] = TokenType.WARRANTY;
        warranties[tokenId] = WarrantyData({
            escrowId: _escrowId,
            seller: _seller,
            startAt: start,
            expiresAt: expiry
        });

        _safeMint(_to, tokenId);
        emit WarrantyMinted(tokenId, _escrowId, _to, expiry);
    }

    function _updateSellerBadge(address _seller) internal returns (uint256 badgeId) {
        badgeId = sellerBadgeTokenId[_seller];

        if (badgeId == 0) {
            badgeId = nextTokenId++;
            sellerBadgeTokenId[_seller] = badgeId;
            tokenType[badgeId] = TokenType.SELLER_BADGE;

            badges[badgeId] = SellerBadgeData({
                completedOrders: 1,
                tier: 1 // Bronze
            });

            _safeMint(_seller, badgeId);
            emit SellerBadgeUpdated(_seller, badgeId, 1, 1);
        } else {
            SellerBadgeData storage badge = badges[badgeId];
            badge.completedOrders += 1;

            if (badge.completedOrders > 50) {
                badge.tier = 3; // Gold
            } else if (badge.completedOrders > 10) {
                badge.tier = 2; // Silver
            }

            emit SellerBadgeUpdated(_seller, badgeId, badge.completedOrders, badge.tier);
        }
    }

    function getSellerTier(address _seller) external view returns (uint8) {
        uint256 badgeId = sellerBadgeTokenId[_seller];
        if (badgeId == 0) return 1;
        return badges[badgeId].tier;
    }

    function isWarrantyValid(uint256 _warrantyTokenId) external view returns (bool) {
        require(tokenType[_warrantyTokenId] == TokenType.WARRANTY, "EscrowNFT: not a warranty token");
        return block.timestamp <= warranties[_warrantyTokenId].expiresAt;
    }

    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        address from = _ownerOf(tokenId);

        if (from != address(0) && to != address(0)) {
            TokenType tType = tokenType[tokenId];
            require(tType == TokenType.RECEIPT, "EscrowNFT: Soulbound token cannot be transferred");
            ReceiptStatus st = receipts[tokenId].status;
            require(
                st != ReceiptStatus.COMPLETED && st != ReceiptStatus.REFUNDED,
                "EscrowNFT: Closed receipt cannot be transferred"
            );
        }

        return super._update(to, tokenId, auth);
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        TokenType tType = tokenType[tokenId];

        string memory title;
        string memory subtitle;
        string memory badgeColor;
        string memory statusText;

        if (tType == TokenType.RECEIPT) {
            ReceiptData memory r = receipts[tokenId];
            title = string(abi.encodePacked("ESCROW RECEIPT #", r.escrowId.toString()));
            subtitle = bytes(r.awb).length > 0
                ? string(abi.encodePacked(r.courier, " | AWB: ", r.awb))
                : string(abi.encodePacked(r.courier, " | Generating AWB..."));
            badgeColor = _receiptBadgeColor(r.status);
            statusText = _receiptStatusLabel(r.status);
        } else if (tType == TokenType.WARRANTY) {
            WarrantyData memory w = warranties[tokenId];
            title = string(abi.encodePacked("WARRANTY CERT #", w.escrowId.toString()));
            subtitle = "Soulbound Buyer Protection";
            badgeColor = "#059669";
            statusText = block.timestamp <= w.expiresAt ? "ACTIVE WARRANTY" : "EXPIRED";
        } else {
            SellerBadgeData memory b = badges[tokenId];
            title = "VERIFIED SELLER BADGE";
            subtitle = string(abi.encodePacked("Completed Orders: ", b.completedOrders.toString()));
            badgeColor = b.tier == 3 ? "#D97706" : (b.tier == 2 ? "#4B5563" : "#92400E");
            statusText = b.tier == 3 ? "TIER: GOLD" : (b.tier == 2 ? "TIER: SILVER" : "TIER: BRONZE");
        }

        string memory svg = string(
            abi.encodePacked(
                '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240" viewBox="0 0 400 240">',
                '<rect width="400" height="240" rx="16" fill="#0F172A"/>',
                '<rect x="16" y="16" width="368" height="208" rx="12" fill="none" stroke="', badgeColor, '" stroke-width="2"/>',
                '<text x="32" y="54" fill="#94A3B8" font-family="monospace" font-size="12">TOKEN ID #', tokenId.toString(), "</text>",
                '<text x="32" y="92" fill="#F8FAFC" font-family="sans-serif" font-size="20" font-weight="bold">', title, "</text>",
                '<text x="32" y="124" fill="#CBD5E1" font-family="sans-serif" font-size="14">', subtitle, "</text>",
                '<rect x="32" y="160" width="230" height="34" rx="8" fill="', badgeColor, '"/>',
                '<text x="46" y="182" fill="#FFFFFF" font-family="monospace" font-size="13" font-weight="bold">', statusText, "</text>",
                "</svg>"
            )
        );

        string memory json = Base64.encode(
            bytes(
                string(
                    abi.encodePacked(
                        '{"name":"', title,
                        '","description":"On-chain verifiable credential for SmartEscrow Auto-Waybill Payment Gateway.",',
                        '"image":"data:image/svg+xml;base64,', Base64.encode(bytes(svg)), '"}'
                    )
                )
            )
        );

        return string(abi.encodePacked("data:application/json;base64,", json));
    }

    function _receiptBadgeColor(ReceiptStatus _status) internal pure returns (string memory) {
        if (_status == ReceiptStatus.LOCKED) return "#64748B";          // Slate
        if (_status == ReceiptStatus.AWAITING_PICKUP) return "#D97706"; // Amber
        if (_status == ReceiptStatus.SHIPPED) return "#2563EB";         // Blue
        if (_status == ReceiptStatus.DELIVERED) return "#7C3AED";       // Purple
        if (_status == ReceiptStatus.COMPLETED) return "#059669";       // Green
        return "#DC2626";                                               // Red
    }

    function _receiptStatusLabel(ReceiptStatus _status) internal pure returns (string memory) {
        if (_status == ReceiptStatus.LOCKED) return "STATUS: LOCKED";
        if (_status == ReceiptStatus.AWAITING_PICKUP) return "STATUS: AWAITING PICKUP";
        if (_status == ReceiptStatus.SHIPPED) return "STATUS: IN TRANSIT";
        if (_status == ReceiptStatus.DELIVERED) return "STATUS: 48H HOLD";
        if (_status == ReceiptStatus.COMPLETED) return "STATUS: COMPLETED";
        return "STATUS: REFUNDED";
    }
}