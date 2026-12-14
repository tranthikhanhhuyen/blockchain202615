// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title ProductRegistry
 * @notice Registers individual physical products with unique identifiers, cryptographic hashes,
 *         manufacturer authorization, duplicate prevention, and lifecycle status management.
 */
contract ProductRegistry {
    enum ProductStatus {
        Unregistered,
        Active,
        Flagged,
        Revoked,
        Recalled
    }

    struct ProductRecord {
        string productId;
        string serialNumber;
        string batchId;
        bytes32 productHash;
        address manufacturer;
        uint64 manufacturingDate;
        uint64 expiryDate;
        uint64 registeredAt;
        ProductStatus status;
        string statusReason;
    }

    address public admin;
    mapping(address => bool) public authorizedManufacturers;
    mapping(address => string) public manufacturerOrgIds;
    mapping(address => bool) public authorizedOperators;

    mapping(bytes32 => ProductRecord) private productsBySerialKey;
    mapping(bytes32 => bool) private serialExists;
    mapping(bytes32 => bool) private productIdExists;

    uint256 public totalRegisteredProducts;

    event ManufacturerApproved(address indexed manufacturer, string orgId, uint64 timestamp);
    event ManufacturerRevoked(address indexed manufacturer, string reason, uint64 timestamp);
    event OperatorUpdated(address indexed operator, bool enabled);
    event ProductRegistered(
        bytes32 indexed serialKey,
        string productId,
        string serialNumber,
        string batchId,
        bytes32 productHash,
        address indexed manufacturer,
        uint64 manufacturingDate,
        uint64 expiryDate,
        uint64 registeredAt
    );
    event ProductStatusUpdated(
        bytes32 indexed serialKey,
        string serialNumber,
        ProductStatus previousStatus,
        ProductStatus newStatus,
        string reason,
        address indexed updatedBy,
        uint64 timestamp
    );

    modifier onlyAdmin() {
        require(msg.sender == admin, "ProductRegistry: caller is not admin");
        _;
    }

    modifier onlyAuthorizedManufacturer() {
        require(
            authorizedManufacturers[msg.sender] || msg.sender == admin,
            "ProductRegistry: caller is not an authorized manufacturer"
        );
        _;
    }

    modifier onlyAuthorizedOperator() {
        require(
            authorizedOperators[msg.sender] || msg.sender == admin,
            "ProductRegistry: caller is not an authorized operator"
        );
        _;
    }

    constructor() {
        admin = msg.sender;
    }

    function _key(string memory value) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(value));
    }

    function setAuthorizedOperator(address operator, bool enabled) external onlyAdmin {
        require(operator != address(0), "ProductRegistry: zero address");
        authorizedOperators[operator] = enabled;
        emit OperatorUpdated(operator, enabled);
    }

    function approveManufacturer(address manufacturer, string calldata orgId) external onlyAdmin {
        require(manufacturer != address(0), "ProductRegistry: zero address");
        require(bytes(orgId).length > 0, "ProductRegistry: empty orgId");
        authorizedManufacturers[manufacturer] = true;
        manufacturerOrgIds[manufacturer] = orgId;
        emit ManufacturerApproved(manufacturer, orgId, uint64(block.timestamp));
    }

    function revokeManufacturer(address manufacturer, string calldata reason) external onlyAdmin {
        require(authorizedManufacturers[manufacturer], "ProductRegistry: manufacturer not approved");
        authorizedManufacturers[manufacturer] = false;
        emit ManufacturerRevoked(manufacturer, reason, uint64(block.timestamp));
    }

    function registerProduct(
        string calldata productId,
        string calldata serialNumber,
        string calldata batchId,
        bytes32 productHash,
        uint64 manufacturingDate,
        uint64 expiryDate
    ) external onlyAuthorizedManufacturer {
        require(bytes(productId).length > 0, "ProductRegistry: empty productId");
        require(bytes(serialNumber).length > 0, "ProductRegistry: empty serialNumber");
        require(bytes(batchId).length > 0, "ProductRegistry: empty batchId");
        require(productHash != bytes32(0), "ProductRegistry: empty productHash");
        require(expiryDate > manufacturingDate, "ProductRegistry: expiry must be after mfg date");

        bytes32 serialKey = _key(serialNumber);
        bytes32 prodKey = _key(productId);

        require(!serialExists[serialKey], "ProductRegistry: duplicate serial number");
        require(!productIdExists[prodKey], "ProductRegistry: duplicate product ID");

        uint64 nowTs = uint64(block.timestamp);
        productsBySerialKey[serialKey] = ProductRecord({
            productId: productId,
            serialNumber: serialNumber,
            batchId: batchId,
            productHash: productHash,
            manufacturer: msg.sender,
            manufacturingDate: manufacturingDate,
            expiryDate: expiryDate,
            registeredAt: nowTs,
            status: ProductStatus.Active,
            statusReason: "Initial on-chain registration"
        });

        serialExists[serialKey] = true;
        productIdExists[prodKey] = true;
        totalRegisteredProducts += 1;

        emit ProductRegistered(
            serialKey,
            productId,
            serialNumber,
            batchId,
            productHash,
            msg.sender,
            manufacturingDate,
            expiryDate,
            nowTs
        );
    }

    function updateProductStatus(
        string calldata serialNumber,
        ProductStatus newStatus,
        string calldata reason
    ) external {
        bytes32 serialKey = _key(serialNumber);
        require(serialExists[serialKey], "ProductRegistry: product not found");
        require(newStatus != ProductStatus.Unregistered, "ProductRegistry: invalid status");

        ProductRecord storage record = productsBySerialKey[serialKey];
        bool isOwnerMfg = (msg.sender == record.manufacturer && authorizedManufacturers[msg.sender]);
        require(
            msg.sender == admin || isOwnerMfg,
            "ProductRegistry: unauthorized status update"
        );

        ProductStatus previous = record.status;
        record.status = newStatus;
        record.statusReason = reason;

        emit ProductStatusUpdated(
            serialKey,
            serialNumber,
            previous,
            newStatus,
            reason,
            msg.sender,
            uint64(block.timestamp)
        );
    }

    function revokeProductByOperator(
        string calldata serialNumber,
        address actor,
        string calldata reason
    ) external onlyAuthorizedOperator {
        bytes32 serialKey = _key(serialNumber);
        require(serialExists[serialKey], "ProductRegistry: product not found");

        ProductRecord storage record = productsBySerialKey[serialKey];
        bool isOwnerMfg = (actor == record.manufacturer && authorizedManufacturers[actor]);
        require(
            actor == admin || isOwnerMfg,
            "ProductRegistry: actor unauthorized to revoke"
        );

        ProductStatus previous = record.status;
        record.status = ProductStatus.Revoked;
        record.statusReason = reason;

        emit ProductStatusUpdated(
            serialKey,
            serialNumber,
            previous,
            ProductStatus.Revoked,
            reason,
            actor,
            uint64(block.timestamp)
        );
    }

    function isProductRegistered(string calldata serialNumber) external view returns (bool) {
        return serialExists[_key(serialNumber)];
    }

    function getProduct(string calldata serialNumber) external view returns (ProductRecord memory) {
        bytes32 serialKey = _key(serialNumber);
        require(serialExists[serialKey], "ProductRegistry: product not found");
        return productsBySerialKey[serialKey];
    }

    function verifyProductHash(
        string calldata serialNumber,
        bytes32 expectedHash
    ) external view returns (bool) {
        bytes32 serialKey = _key(serialNumber);
        if (!serialExists[serialKey]) {
            return false;
        }
        return productsBySerialKey[serialKey].productHash == expectedHash;
    }

    function isManufacturerAuthorized(address manufacturer) external view returns (bool) {
        return authorizedManufacturers[manufacturer] || manufacturer == admin;
    }
}
