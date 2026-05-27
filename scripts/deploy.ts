import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying with:", deployer.address);

  const BTToken = await ethers.getContractFactory("BTToken");
  const btToken = await BTToken.deploy();
  await btToken.waitForDeployment();
  console.log("BTToken:", await btToken.getAddress());

  const BirexCore = await ethers.getContractFactory("BirexCore");
  const core = await BirexCore.deploy(await btToken.getAddress());
  await core.waitForDeployment();
  console.log("BirexCore:", await core.getAddress());

  // authorize core to mint BT
  await btToken.setAuthorizedMinter(await core.getAddress());
  console.log("Authorized BirexCore as minter");
}

main().catch((err) => { console.error(err); process.exit(1); });
