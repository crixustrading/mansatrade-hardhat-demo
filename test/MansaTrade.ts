import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";
import { zeroAddress, getAddress, parseEther } from "viem";

describe("MansaTrade", async function () {
  const { viem } = await network.connect();

  // Test constants
  const ONE_ETH = parseEther("1");
  const POINT_ONE_ETH = parseEther("0.1");
  const HALF_ETH = parseEther("0.5");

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

    it("Should set the correct initial fee values", async function () {
      const { mansaTrade } = await deployMansaTrade();

      const fee = await mansaTrade.read.fee();
      const firFee = await mansaTrade.read.fir_fee();
      const secFee = await mansaTrade.read.sec_fee();

      assert.equal(fee, 45n, "Fee should be 45 basis points");
      assert.equal(firFee, 80n, "First fee share should be 80%");
      assert.equal(secFee, 20n, "Second fee share should be 20%");
    });
  });

  describe("createOffer", async function () {
    it("Should create an ETH offer with correct parameters", async function () {
      const { mansaTrade, deployer } = await deployMansaTrade();

      // Create an offer for ETH trading
      await mansaTrade.write.createOffer([
        zeroAddress,           // token_address (zero address for ETH)
        "USD",                 // fiat currency
        "1.05",                // rate
        "Bank Transfer",       // payment_options
        "public_key_123",      // public_key
        "Terms and conditions", // offer_terms
        30,                    // time_limit (minutes)
        true,                  // eth flag (true = native ETH)
        ONE_ETH,               // token_amount
        POINT_ONE_ETH,         // min_limit
        HALF_ETH,              // max_limit
      ]);

      // Verify the offer was created
      const offers = await mansaTrade.read.getOffers();
      assert.equal(offers.length, 1, "Should have exactly one offer");

      const offer = offers[0];

      // Verify offer owner
      assert.equal(
        getAddress(offer.owner),
        getAddress(deployer.account.address),
        "Offer owner should be the creator"
      );

      // Verify offer parameters
      assert.equal(offer.token_address, zeroAddress, "Token address should be zero for ETH");
      assert.equal(offer.fiat, "USD", "Fiat currency should match");
      assert.equal(offer.rate, "1.05", "Rate should match");
      assert.equal(offer.payment_options, "Bank Transfer", "Payment options should match");
      assert.equal(offer.offer_terms, "Terms and conditions", "Terms should match");
      assert.equal(offer.time_limit, 30, "Time limit should match");
      assert.equal(offer.eth, true, "ETH flag should be true");
      assert.equal(offer.token_amount, ONE_ETH, "Token amount should match");
      assert.equal(offer.min_limit, POINT_ONE_ETH, "Min limit should match");
      assert.equal(offer.max_limit, HALF_ETH, "Max limit should match");

      // Verify initial state
      assert.equal(offer.status, true, "Offer should be active");
      assert.equal(offer.bought, 0n, "Bought amount should be zero initially");
      assert.equal(offer.offer_index, 0n, "First offer index should be 0");
    });

    it("Should auto-create user profile when creating first offer", async function () {
      const { mansaTrade, deployer } = await deployMansaTrade();

      // Create an offer
      await mansaTrade.write.createOffer([
        zeroAddress, "USD", "1.05", "Bank Transfer", "pk_123", "Terms",
        30, true, ONE_ETH, POINT_ONE_ETH, HALF_ETH,
      ]);

      // Verify user profile was created
      const user = await mansaTrade.read.getUser([deployer.account.address]);

      assert.equal(
        getAddress(user.user_address),
        getAddress(deployer.account.address),
        "User address should be set"
      );
      assert.equal(user.verified, false, "New user should not be verified");
      assert.equal(user.thumbs_up, 0n, "New user should have 0 thumbs up");
      assert.equal(user.thumbs_down, 0n, "New user should have 0 thumbs down");
    });

    it("Should track offer indexes for user", async function () {
      const { mansaTrade, deployer } = await deployMansaTrade();

      // Create first offer
      await mansaTrade.write.createOffer([
        zeroAddress, "USD", "1.05", "Bank Transfer", "pk1", "Terms 1",
        30, true, ONE_ETH, POINT_ONE_ETH, HALF_ETH,
      ]);

      // Create second offer
      await mansaTrade.write.createOffer([
        zeroAddress, "EUR", "0.95", "PayPal", "pk2", "Terms 2",
        60, true, parseEther("2"), parseEther("0.2"), ONE_ETH,
      ]);

      // Verify user's offer indexes are tracked
      const offerIndexes = await mansaTrade.read.getOfferIndexesOfUser([deployer.account.address]);

      assert.equal(offerIndexes.length, 2, "User should have 2 offers");
      assert.equal(offerIndexes[0], 0n, "First offer index should be 0");
      assert.equal(offerIndexes[1], 1n, "Second offer index should be 1");
    });

    it("Should create multiple offers with independent data", async function () {
      const { mansaTrade } = await deployMansaTrade();

      // Create USD offer
      await mansaTrade.write.createOffer([
        zeroAddress, "USD", "1.05", "Bank Transfer", "pk1", "USD Terms",
        30, true, ONE_ETH, POINT_ONE_ETH, HALF_ETH,
      ]);

      // Create EUR offer
      await mansaTrade.write.createOffer([
        zeroAddress, "EUR", "0.92", "SEPA", "pk2", "EUR Terms",
        45, true, parseEther("2"), parseEther("0.5"), parseEther("1.5"),
      ]);

      // Verify total offers
      const offers = await mansaTrade.read.getOffers();
      assert.equal(offers.length, 2, "Should have 2 offers");

      // Verify first offer via getOfferByIndex
      const offer0 = await mansaTrade.read.getOfferByIndex([0n]);
      assert.equal(offer0.fiat, "USD");
      assert.equal(offer0.rate, "1.05");
      assert.equal(offer0.payment_options, "Bank Transfer");
      assert.equal(offer0.offer_index, 0n);

      // Verify second offer via getOfferByIndex
      const offer1 = await mansaTrade.read.getOfferByIndex([1n]);
      assert.equal(offer1.fiat, "EUR");
      assert.equal(offer1.rate, "0.92");
      assert.equal(offer1.payment_options, "SEPA");
      assert.equal(offer1.offer_index, 1n);
    });

    it("Should set created_at timestamp", async function () {
      const { mansaTrade } = await deployMansaTrade();

      await mansaTrade.write.createOffer([
        zeroAddress, "USD", "1.05", "Bank Transfer", "pk1", "Terms",
        30, true, ONE_ETH, POINT_ONE_ETH, HALF_ETH,
      ]);

      const offer = await mansaTrade.read.getOfferByIndex([0n]);

      // created_at should be a non-zero timestamp
      assert.ok(offer.created_at > 0n, "created_at should be set");
    });
  });
});
