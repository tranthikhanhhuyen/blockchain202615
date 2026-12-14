const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("TRUSTCHAIN Smart Contracts", function () {
  let admin, mfgA, mfgB, unauthorized, consumer;
  let registry, tracker, authManager;

  beforeEach(async function () {
    [admin, mfgA, mfgB, unauthorized, consumer] = await ethers.getSigners();

    const ProductRegistry = await ethers.getContractFactory("ProductRegistry");
    registry = await ProductRegistry.deploy();
    await registry.waitForDeployment();

    const SupplyChainTracker = await ethers.getContractFactory("SupplyChainTracker");
    tracker = await SupplyChainTracker.deploy(await registry.getAddress());
    await tracker.waitForDeployment();

    const AuthenticationManager = await ethers.getContractFactory("AuthenticationManager");
    authManager = await AuthenticationManager.deploy(
      await registry.getAddress(),
      await tracker.getAddress()
    );
    await authManager.waitForDeployment();

    await registry.setAuthorizedOperator(await authManager.getAddress(), true);
  });

  it("enforces manufacturer approval access control", async function () {
    const hash = ethers.keccak256(ethers.toUtf8Bytes("lumiere-serum-001"));
    const now = Math.floor(Date.now() / 1000);

    await expect(
      registry.connect(unauthorized).registerProduct(
        "PRD-001", "TC-LUM-001", "BATCH-01", hash, now - 86400, now + 86400 * 365
      )
    ).to.be.revertedWith("ProductRegistry: caller is not an authorized manufacturer");

    await expect(
      registry.connect(unauthorized).approveManufacturer(mfgA.address, "ORG-LUM")
    ).to.be.revertedWith("ProductRegistry: caller is not admin");

    await expect(registry.connect(admin).approveManufacturer(mfgA.address, "ORG-LUM"))
      .to.emit(registry, "ManufacturerApproved");

    await expect(
      registry.connect(mfgA).registerProduct(
        "PRD-001", "TC-LUM-001", "BATCH-01", hash, now - 86400, now + 86400 * 365
      )
    ).to.emit(registry, "ProductRegistered");
  });

  it("prevents duplicate serial numbers and product IDs", async function () {
    await registry.approveManufacturer(mfgA.address, "ORG-LUM");
    const hash = ethers.keccak256(ethers.toUtf8Bytes("serum-dup"));
    const now = Math.floor(Date.now() / 1000);

    await registry.connect(mfgA).registerProduct(
      "PRD-100", "TC-LUM-100", "B-1", hash, now - 1000, now + 100000
    );

    await expect(
      registry.connect(mfgA).registerProduct(
        "PRD-101", "TC-LUM-100", "B-1", hash, now - 1000, now + 100000
      )
    ).to.be.revertedWith("ProductRegistry: duplicate serial number");

    await expect(
      registry.connect(mfgA).registerProduct(
        "PRD-100", "TC-LUM-101", "B-1", hash, now - 1000, now + 100000
      )
    ).to.be.revertedWith("ProductRegistry: duplicate product ID");
  });

  it("records chronological supply chain events and restricts unauthorized actors", async function () {
    await registry.approveManufacturer(mfgA.address, "ORG-LUM");
    await registry.approveManufacturer(mfgB.address, "ORG-AUR");
    const hash = ethers.keccak256(ethers.toUtf8Bytes("serum-sc"));
    const now = Math.floor(Date.now() / 1000);

    await registry.connect(mfgA).registerProduct(
      "PRD-200", "TC-LUM-200", "B-2", hash, now - 86400, now + 86400 * 180
    );

    const meta = ethers.keccak256(ethers.toUtf8Bytes("qc-passed"));
    await expect(
      tracker.connect(mfgB).recordEvent(
        "TC-LUM-200", 0, "Aurelia", "Zurich", meta, "Unauthorized tamper"
      )
    ).to.be.revertedWith("SupplyChainTracker: caller unauthorized for this product");

    await expect(
      tracker.connect(mfgA).recordEvent(
        "TC-LUM-200", 0, "Lumiere Botanics", "Paris, France", meta, "Manufactured & sealed"
      )
    ).to.emit(tracker, "SupplyChainEventRecorded");

    await tracker.connect(mfgA).recordEvent(
      "TC-LUM-200", 2, "EuroCosmetics Logistics", "Lyon, France", meta, "Dispatched to distributor"
    );

    const history = await tracker.getProductHistory("TC-LUM-200");
    expect(history.length).to.equal(2);
    expect(history[0].location).to.equal("Paris, France");
    expect(history[1].location).to.equal("Lyon, France");
  });

  it("verifies hashes, tracks verification stats, and supports authorized revocation", async function () {
    await registry.approveManufacturer(mfgA.address, "ORG-LUM");
    const hash = ethers.keccak256(ethers.toUtf8Bytes("serum-verify"));
    const wrongHash = ethers.keccak256(ethers.toUtf8Bytes("tampered-data"));
    const now = Math.floor(Date.now() / 1000);

    await registry.connect(mfgA).registerProduct(
      "PRD-300", "TC-LUM-300", "B-3", hash, now - 86400, now + 86400 * 365
    );

    const v1 = await authManager.verifyProduct("TC-LUM-300", hash);
    expect(v1.exists).to.equal(true);
    expect(v1.hashMatches).to.equal(true);
    expect(v1.isRevoked).to.equal(false);
    expect(v1.isExpired).to.equal(false);
    expect(v1.manufacturerAuthorized).to.equal(true);

    const vWrong = await authManager.verifyProduct("TC-LUM-300", wrongHash);
    expect(vWrong.hashMatches).to.equal(false);

    await expect(
      authManager.connect(consumer).recordVerification("TC-LUM-300", hash, 1, "Paris, FR")
    ).to.emit(authManager, "ProductVerified");

    const stats = await authManager.getVerificationStats("TC-LUM-300");
    expect(stats.totalVerifications).to.equal(1n);

    // Unauthorized user cannot revoke
    await expect(
      authManager.connect(unauthorized).revokeAuthentication("TC-LUM-300", "Fake revoke")
    ).to.be.revertedWith("ProductRegistry: actor unauthorized to revoke");

    // Owning manufacturer can revoke
    await expect(
      authManager.connect(mfgA).revokeAuthentication("TC-LUM-300", "Batch recall approved")
    ).to.emit(authManager, "AuthenticationRevoked");

    const vRevoked = await authManager.verifyProduct("TC-LUM-300", hash);
    expect(vRevoked.isRevoked).to.equal(true);
  });
});
