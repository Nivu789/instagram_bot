const express = require("express");

const {
  getAutomations,
  getAutomation,
  createAutomation,
  updateAutomation,
  toggleAutomation,
  deleteAutomation,
} = require("../controllers/automation.controller");

const router = express.Router();

router.get("/", getAutomations);

router.get("/:id", getAutomation);

router.post("/", createAutomation);

router.put("/:id", updateAutomation);

router.patch("/:id/toggle", toggleAutomation);

router.delete("/:id", deleteAutomation);

module.exports = router;