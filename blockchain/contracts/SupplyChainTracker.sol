// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./ProductRegistry.sol";

/**
 * @title SupplyChainTracker
 * @notice Records immutable, chronological supply chain events for registered products.
 */
contract SupplyChainTracker {
    enum EventType {
        Manufactured,
        Packaged,
        TransferredToDistributor,
        ReceivedByDistributor,
        TransferredToRetailer,
        ReceivedByRetailer,
        AvailableForSale,
        RecallInitiated
    }

    struct SupplyChainEvent {
        uint256 eventIndex;
        EventType eventType;
        string actorOrganization;
        string location;
        bytes32 metadataHash;
        string notes;
        address recordedBy;
        uint64 timestamp;
    }

    ProductRegistry public immutable registry;
    mapping(bytes32 => SupplyChainEvent[]) private productHistories;
    uint256 public totalEvents;

    event SupplyChainEventRecorded(
        bytes32 indexed serialKey,
        string serialNumber,
        uint256 indexed eventIndex,
        EventType eventType,
        string actorOrganization,
        string location,
        bytes32 metadataHash,
        address indexed recordedBy,
        uint64 timestamp
    );

    constructor(address registryAddress) {
        require(registryAddress != address(0), "SupplyChainTracker: zero registry address");
        registry = ProductRegistry(registryAddress);
    }

    function _key(string memory value) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(value));
    }

    function recordEvent(
        string calldata serialNumber,
        EventType eventType,
        string calldata actorOrganization,
        string calldata location,
        bytes32 metadataHash,
        string calldata notes
    ) external {
        require(registry.isProductRegistered(serialNumber), "SupplyChainTracker: product not registered");
        require(bytes(actorOrganization).length > 0, "SupplyChainTracker: empty organization");
        require(bytes(location).length > 0, "SupplyChainTracker: empty location");

        ProductRegistry.ProductRecord memory record = registry.getProduct(serialNumber);
        bool isAdmin = (msg.sender == registry.admin());
        bool isOwnerMfg = (
            msg.sender == record.manufacturer && registry.isManufacturerAuthorized(msg.sender)
        );
        require(
            isAdmin || isOwnerMfg,
            "SupplyChainTracker: caller unauthorized for this product"
        );

        bytes32 serialKey = _key(serialNumber);
        uint256 idx = productHistories[serialKey].length;
        uint64 nowTs = uint64(block.timestamp);

        productHistories[serialKey].push(
            SupplyChainEvent({
                eventIndex: idx,
                eventType: eventType,
                actorOrganization: actorOrganization,
                location: location,
                metadataHash: metadataHash,
                notes: notes,
                recordedBy: msg.sender,
                timestamp: nowTs
            })
        );

        totalEvents += 1;

        emit SupplyChainEventRecorded(
            serialKey,
            serialNumber,
            idx,
            eventType,
            actorOrganization,
            location,
            metadataHash,
            msg.sender,
            nowTs
        );
    }

    function getProductHistory(
        string calldata serialNumber
    ) external view returns (SupplyChainEvent[] memory) {
        return productHistories[_key(serialNumber)];
    }

    function getEventCount(string calldata serialNumber) external view returns (uint256) {
        return productHistories[_key(serialNumber)].length;
    }
}
