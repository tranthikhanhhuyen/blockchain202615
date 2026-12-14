const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer, mfg1, mfg2, mfg3, mfg4] = await hre.ethers.getSigners();

  console.log("Deploying TRUSTCHAIN smart contracts with admin:", deployer.address);

  const ProductRegistry = await hre.ethers.getContractFactory("ProductRegistry");
  const productRegistry = await ProductRegistry.deploy();
  await productRegistry.waitForDeployment();
  const registryAddress = await productRegistry.getAddress();

  const SupplyChainTracker = await hre.ethers.getContractFactory("SupplyChainTracker");
  const supplyChainTracker = await SupplyChainTracker.deploy(registryAddress);
  await supplyChainTracker.waitForDeployment();
  const trackerAddress = await supplyChainTracker.getAddress();

  const AuthenticationManager = await hre.ethers.getContractFactory("AuthenticationManager");
  const authManager = await AuthenticationManager.deploy(registryAddress, trackerAddress);
  await authManager.waitForDeployment();
  const authManagerAddress = await authManager.getAddress();

  // Grant AuthenticationManager operator permissions on ProductRegistry
  const opTx = await productRegistry.setAuthorizedOperator(authManagerAddress, true);
  await opTx.wait();

  const network = await hre.ethers.provider.getNetwork();
  const deploymentInfo = {
    network: hre.network.name,
    chainId: Number(network.chainId),
    deployedAt: new Date().toISOString(),
    adminAddress: deployer.address,
    demoManufacturerWallets: {
      lumiere: mfg1 ? mfg1.address : deployer.address,
      aurelia: mfg2 ? mfg2.address : deployer.address,
      soraia: mfg3 ? mfg3.address : deployer.address,
      veritas: mfg4 ? mfg4.address : deployer.address
    },
    contracts: {
      ProductRegistry: {
        address: registryAddress,
        abi: JSON.parse(productRegistry.interface.formatJson())
      },
      SupplyChainTracker: {
        address: trackerAddress,
        abi: JSON.parse(supplyChainTracker.interface.formatJson())
      },
      AuthenticationManager: {
        address: authManagerAddress,
        abi: JSON.parse(authManager.interface.formatJson())
      }
    }
  };

  const outDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${hre.network.name}.json`);
  fs.writeFileSync(outPath, JSON.stringify(deploymentInfo, null, 2));

  console.log("ProductRegistry deployed at:", registryAddress);
  console.log("SupplyChainTracker deployed at:", trackerAddress);
  console.log("AuthenticationManager deployed at:", authManagerAddress);
  console.log("Deployment manifest written to:", outPath);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
