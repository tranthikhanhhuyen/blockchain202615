// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./ProductRegistry.sol";
import "./SupplyChainTracker.sol";

/**
 * @title AuthenticationManager
 * @notice Verifies registered product identities against cryptographic hashes, records
 *         verification telemetry events on-chain, and enforces authorized revocations.
 */
contract AuthenticationManager {
    enum VerificationOutcome {
        NotFound,
        Verified,
        Suspicious,
        Revoked,
        Expired
    }

    struct VerificationStats {
        uint256 totalVerifications;
        uint64 firstVerifiedAt;
        uint64 lastVerifiedAt;
        VerificationOutcome lastOutcome;
    }

    ProductRegistry public immutable registry;
    SupplyChainTracker public immutable tracker;

    mapping(bytes32 => VerificationStats) private statsBySerialKey;
    uint256 public totalVerificationsRecorded;

    event ProductVerified(
        bytes32 indexed serialKey,
        string serialNumber,
        bytes32 computedHash,
        VerificationOutcome outcome,
        string locationHint,
        address indexed verifier,
        uint64 timestamp
    );

    event AuthenticationRevoked(
        bytes32 indexed serialKey,
        string serialNumber,
        string reason,
        address indexed revokedBy,
        uint64 timestamp
    );

    constructor(address registryAddress, address trackerAddress) {
        require(registryAddress != address(0), "AuthenticationManager: zero registry");
        require(trackerAddress != address(0), "AuthenticationManager: zero tracker");
        registry = ProductRegistry(registryAddress);
        tracker = SupplyChainTracker(trackerAddress);
    }

    function _key(string memory value) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(value));
    }

    function verifyProduct(
        string calldata serialNumber,
        bytes32 computedHash
    )
        external
        view
        returns (
            bool exists,
            bool hashMatches,
            bool isRevoked,
            bool isExpired,
            bool manufacturerAuthorized,
            uint8 registryStatus,
            uint256 supplyChainEventCount,
            address manufacturer,
            bytes32 storedHash
        )
    {
        if (!registry.isProductRegistered(serialNumber)) {
            return (false, false, false, false, false, 0, 0, address(0), bytes32(0));
        }

        ProductRegistry.ProductRecord memory record = registry.getProduct(serialNumber);
        exists = true;
        storedHash = record.productHash;
        hashMatches = (record.productHash == computedHash);
        isRevoked = (
            record.status == ProductRegistry.ProductStatus.Revoked ||
            record.status == ProductRegistry.ProductStatus.Recalled
        );
        isExpired = (block.timestamp > record.expiryDate);
        manufacturerAuthorized = registry.isManufacturerAuthorized(record.manufacturer);
        registryStatus = uint8(record.status);
        supplyChainEventCount = tracker.getEventCount(serialNumber);
        manufacturer = record.manufacturer;
    }

    function recordVerification(
        string calldata serialNumber,
        bytes32 computedHash,
        VerificationOutcome outcome,
        string calldata locationHint
    ) external {
        bytes32 serialKey = _key(serialNumber);
        VerificationStats storage stats = statsBySerialKey[serialKey];
        uint64 nowTs = uint64(block.timestamp);

        if (stats.totalVerifications == 0) {
            stats.firstVerifiedAt = nowTs;
        }
        stats.totalVerifications += 1;
        stats.lastVerifiedAt = nowTs;
        stats.lastOutcome = outcome;

        totalVerificationsRecorded += 1;

        emit ProductVerified(
            serialKey,
            serialNumber,
            computedHash,
            outcome,
            locationHint,
            msg.sender,
            nowTs
        );
    }

    function revokeAuthentication(
        string calldata serialNumber,
        string calldata reason
    ) external {
        require(bytes(reason).length > 0, "AuthenticationManager: reason required");
        registry.revokeProductByOperator(serialNumber, msg.sender, reason);

        emit AuthenticationRevoked(
            _key(serialNumber),
            serialNumber,
            reason,
            msg.sender,
            uint64(block.timestamp)
        );
    }

    function getVerificationStats(
        string calldata serialNumber
    ) external view returns (VerificationStats memory) {
        return statsBySerialKey[_key(serialNumber)];
    }
}
