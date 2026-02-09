import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";
import { zeroAddress, getAddress } from "viem";

describe("MansaTrade", async function () {
  const { viem } = await network.connect();

  async function deployMansaTrade() {
    const [deployer, feeReceiver1, feeReceiver2, user1] = await viem.getWalletClients();

    const mansaTrade = await viem.deployContract("MansaTrade", [
      feeReceiver1.account.address,
      feeReceiver2.account.address,
    ]);

    return { mansaTrade, deployer, feeReceiver1, feeReceiver2, user1 };
  }

  describe("Deployment", async function () {
    it("Should deploy the contract successfully", async function () {
      const { mansaTrade } = await deployMansaTrade();
      assert.ok(mansaTrade.address, "Contract should have an address");
    });

    it("Should set the correct fee dividers", async function () {
      const { mansaTrade, feeReceiver1, feeReceiver2 } = await deployMansaTrade();

      const firDiv = await mansaTrade.read.fir_div();
      const secDiv = await mansaTrade.read.sec_div();

      assert.equal(getAddress(firDiv), getAddress(feeReceiver1.account.address));
      assert.equal(getAddress(secDiv), getAddress(feeReceiver2.account.address));
    });
  });

  describe("createOffer", async function () {
    it("Should create an offer successfully", async function () {
      const { mansaTrade } = await deployMansaTrade();

      // Create an offer for ETH trading
      await mansaTrade.write.createOffer([
        zeroAddress,              // token_address (zero for ETH)
        "USD",                    // fiat currency
        "1.05",                   // rate
        "Bank Transfer",          // payment_options
        "public_key_123",         // public_key
        "Terms and conditions",   // offer_terms
        30,                       // time_limit (minutes)
        true,                     // eth (true = ETH, false = ERC20)
        1000000000000000000n,     // token_amount (1 ETH in wei)
        100000000000000000n,      // min_limit (0.1 ETH)
        500000000000000000n,      // max_limit (0.5 ETH)
      ]);

      // Verify the offer was created by fetching all offers
      const offers = await mansaTrade.read.getOffers();

      assert.equal(offers.length, 1, "Should have exactly one offer");
      assert.equal(offers[0].fiat, "USD", "Fiat should be USD");
      assert.equal(offers[0].rate, "1.05", "Rate should be 1.05");
      assert.equal(offers[0].eth, true, "Should be an ETH offer");
      assert.equal(offers[0].status, true, "Offer should be active");
      assert.equal(offers[0].payment_options, "Bank Transfer", "Payment option should match");
    });

    it("Should auto-create user when creating first offer", async function () {
      const { mansaTrade, deployer } = await deployMansaTrade();

      // Create an offer
      await mansaTrade.write.createOffer([
        zeroAddress,
        "USD",
        "1.05",
        "Bank Transfer",
        "public_key_123",
        "Terms",
        30,
        true,
        1000000000000000000n,
        100000000000000000n,
        500000000000000000n,
      ]);

      // Verify user was created
      const user = await mansaTrade.read.getUser([deployer.account.address]);

      assert.equal(getAddress(user.user_address), getAddress(deployer.account.address));
      assert.equal(user.verified, false);
      assert.equal(user.thumbs_up, 0n);
      assert.equal(user.thumbs_down, 0n);
    });

    it("Should track offer indexes for user", async function () {
      const { mansaTrade, deployer } = await deployMansaTrade();

      // Create two offers
      await mansaTrade.write.createOffer([
        zeroAddress, "USD", "1.05", "Bank Transfer", "pk1", "Terms 1",
        30, true, 1000000000000000000n, 100000000000000000n, 500000000000000000n,
      ]);

      await mansaTrade.write.createOffer([
        zeroAddress, "EUR", "0.95", "PayPal", "pk2", "Terms 2",
        60, true, 2000000000000000000n, 200000000000000000n, 1000000000000000000n,
      ]);

      // Verify user's offer indexes
      const userOfferIndexes = await mansaTrade.read.getOfferIndexesOfUser([deployer.account.address]);

      assert.equal(userOfferIndexes.length, 2);
      assert.equal(userOfferIndexes[0], 0n);
      assert.equal(userOfferIndexes[1], 1n);
    });

    it("Should create multiple offers with correct data", async function () {
      const { mansaTrade } = await deployMansaTrade();

      // Create first offer
      await mansaTrade.write.createOffer([
        zeroAddress, "USD", "1.05", "Bank Transfer", "pk1", "Terms 1",
        30, true, 1000000000000000000n, 100000000000000000n, 500000000000000000n,
      ]);

      // Create second offer
      await mansaTrade.write.createOffer([
        zeroAddress, "EUR", "0.95", "PayPal", "pk2", "Terms 2",
        60, true, 2000000000000000000n, 200000000000000000n, 1000000000000000000n,
      ]);

      // Verify both offers exist
      const offers = await mansaTrade.read.getOffers();
      assert.equal(offers.length, 2);

      // Verify first offer using getOfferByIndex
      const offer0 = await mansaTrade.read.getOfferByIndex([0n]);
      assert.equal(offer0.fiat, "USD");
      assert.equal(offer0.offer_index, 0n);

      // Verify second offer
      const offer1 = await mansaTrade.read.getOfferByIndex([1n]);
      assert.equal(offer1.fiat, "EUR");
      assert.equal(offer1.offer_index, 1n);
    });
  });
});
