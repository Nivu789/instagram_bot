const crypto = require("crypto");

const {
  processWebhook,
} = require("../services/automation.service");

const safeCompare = (provided, expected) => {
  if (
    typeof provided !== "string" ||
    typeof expected !== "string" ||
    !expected
  ) {
    return false;
  }

  const actualBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);

  return (
    actualBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(
      actualBuffer,
      expectedBuffer
    )
  );
};

// Meta webhook verification
const verifyWebhook = (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  const expectedToken =
    process.env.INSTAGRAM_VERIFY_TOKEN;

  if (
    mode === "subscribe" &&
    typeof challenge === "string" &&
    /^\d+$/.test(challenge) &&
    safeCompare(token, expectedToken)
  ) {
    console.log("Instagram webhook verified");

    return res
      .status(200)
      .type("text/plain")
      .send(challenge);
  }

  return res.sendStatus(403);
};

// Receive Instagram webhook events
const handleWebhook = (req, res) => {
  const signature =
    req.headers["x-hub-signature-256"];

  const appSecret =
    process.env.INSTAGRAM_APP_SECRET;

  if (
    typeof signature !== "string" ||
    !/^sha256=[a-f0-9]{64}$/i.test(signature) ||
    !Buffer.isBuffer(req.rawBody) ||
    !appSecret
  ) {
    return res.sendStatus(403);
  }

  const expectedSignature =
    "sha256=" +
    crypto
      .createHmac("sha256", appSecret)
      .update(req.rawBody)
      .digest("hex");

  if (!safeCompare(signature, expectedSignature)) {
    return res.sendStatus(403);
  }

  // Validate basic webhook structure
  if (
    !req.body ||
    req.body.object !== "instagram" ||
    !Array.isArray(req.body.entry)
  ) {
    return res.sendStatus(400);
  }

  // Acknowledge Meta
  res.sendStatus(200);

  // Process the webhook asynchronously
  Promise.resolve()
    .then(() => processWebhook(req.body))
    .catch((error) => {
      console.error("Webhook processing failed", {
        name: error.name,
        status: error.response?.status,
      });
    });
};

module.exports = {
  verifyWebhook,
  handleWebhook,
};