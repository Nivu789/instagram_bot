const express = require("express");

const {
  getDeliveries,
  getDelivery,
} = require("../controllers/delivery.controller");

const router = express.Router();

router.get("/", getDeliveries);
router.get("/:id", getDelivery);

module.exports = router;