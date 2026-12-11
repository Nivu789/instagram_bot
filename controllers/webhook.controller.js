const crypto = require("crypto");

const {
  processWebhook,
} = require("../services/automation.service");

const verifyWebhook = (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (
    mode === "subscribe" &&
    token === process.env.INSTAGRAM_VERIFY_TOKEN
  ) {
    console.log("Instagram webhook verified!");

    return res.status(200).send(challenge);
  }

  return res.sendStatus(403);
};

const handleWebhook = (req, res) => {
  const signature = req.headers["x-hub-signature-256"];

  if (!signature || !req.rawBody || !process.env.INSTAGRAM_APP_SECRET) {
    return res.sendStatus(403);
  }

  const expectedSignature =
    "sha256=" +
    crypto
      .createHmac("sha256", process.env.INSTAGRAM_APP_SECRET)
      .update(req.rawBody)
      .digest("hex");

  const actual = Buffer.from(signature);
  const expected = Buffer.from(expectedSignature);

  if (
    actual.length !== expected.length ||
    !crypto.timingSafeEqual(actual, expected)
  ) {
    return res.sendStatus(403);
  }

  res.sendStatus(200);

  processWebhook(req.body).catch((error) => {
    console.error("Webhook processing failed:", error.message);
  });
};

module.exports = {
  verifyWebhook,
  handleWebhook,
};