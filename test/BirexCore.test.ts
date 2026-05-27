import { expect } from "chai";
import { ethers } from "hardhat";
import { BTToken, BirexCore } from "../typechain-types";

describe("BirexCore", () => {
  let btToken: BTToken;
  let core: BirexCore;
  let owner: any;
  let trader: any;

  beforeEach(async () => {
    [owner, trader] = await ethers.getSigners();

    const BTToken = await ethers.getContractFactory("BTToken");
    btToken = await BTToken.deploy();

    const BirexCore = await ethers.getContractFactory("BirexCore");
    core = await BirexCore.deploy(await btToken.getAddress());

    await btToken.setAuthorizedMinter(await core.getAddress());
  });

  it("deploys correctly", async () => {
    expect(await core.btToken()).to.equal(await btToken.getAddress());
  });

  it("owner can add assets", async () => {
    const fakeFeed = ethers.Wallet.createRandom().address;
    await core.addAsset(fakeFeed);
    expect(await core.supportedAssets(fakeFeed)).to.be.true;
  });

  it("BTToken mints correctly", async () => {
    await btToken.mint(trader.address, ethers.parseEther("100"));
    expect(await btToken.balanceOf(trader.address)).to.equal(ethers.parseEther("100"));
  });

  it("BTToken burn works", async () => {
    await btToken.mint(trader.address, ethers.parseEther("100"));
    await btToken.connect(trader).burn(ethers.parseEther("50"));
    expect(await btToken.balanceOf(trader.address)).to.equal(ethers.parseEther("50"));
  });
});
