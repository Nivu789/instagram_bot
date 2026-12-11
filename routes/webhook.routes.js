const express = require("express");

const {
  verifyWebhook,
  handleWebhook,
} = require("../controllers/webhook.controller");

const router = express.Router();

router.get("/", verifyWebhook);
router.post("/", handleWebhook);

module.exports = router;