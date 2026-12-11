const Automation = require("../models/automation.model");

const allowedFields = [
  "name",
  "mediaId",
  "keywords",
  "message",
  "productLink",
  "publicReply",
  "isActive",
];

const getAllowedFields = (body) => {
  return Object.fromEntries(
    allowedFields
      .filter((field) => Object.hasOwn(body, field))
      .map((field) => [field, body[field]])
  );
};

const accountFilter = () => ({
  instagramAccountId: process.env.INSTAGRAM_ACCOUNT_ID,
});

// Get all automations
const getAutomations = async (req, res, next) => {
  try {
    const automations = await Automation.find(
      accountFilter()
    ).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      data: automations,
    });
  } catch (error) {
    next(error);
  }
};

// Get a single automation
const getAutomation = async (req, res, next) => {
  try {
    const automation = await Automation.findOne({
      _id: req.params.id,
      ...accountFilter(),
    });

    if (!automation) {
      return res.status(404).json({
        success: false,
        message: "Automation not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: automation,
    });
  } catch (error) {
    next(error);
  }
};

// Create automation
const createAutomation = async (req, res, next) => {
  try {
    const automation = await Automation.create({
      ...getAllowedFields(req.body),
      ...accountFilter(),
    });

    return res.status(201).json({
      success: true,
      message: "Automation created successfully",
      data: automation,
    });
  } catch (error) {
    next(error);
  }
};

// Update automation
const updateAutomation = async (req, res, next) => {
  try {
    const automation = await Automation.findOneAndUpdate(
      {
        _id: req.params.id,
        ...accountFilter(),
      },
      {
        $set: getAllowedFields(req.body),
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!automation) {
      return res.status(404).json({
        success: false,
        message: "Automation not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Automation updated successfully",
      data: automation,
    });
  } catch (error) {
    next(error);
  }
};

// Enable or disable automation
const toggleAutomation = async (req, res, next) => {
  try {
    const { isActive } = req.body;

    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isActive must be a boolean",
      });
    }

    const automation = await Automation.findOneAndUpdate(
      {
        _id: req.params.id,
        ...accountFilter(),
      },
      {
        $set: { isActive },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!automation) {
      return res.status(404).json({
        success: false,
        message: "Automation not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: isActive
        ? "Automation enabled"
        : "Automation disabled",
      data: automation,
    });
  } catch (error) {
    next(error);
  }
};

// Delete automation
const deleteAutomation = async (req, res, next) => {
  try {
    const automation = await Automation.findOneAndDelete({
      _id: req.params.id,
      ...accountFilter(),
    });

    if (!automation) {
      return res.status(404).json({
        success: false,
        message: "Automation not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Automation deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAutomations,
  getAutomation,
  createAutomation,
  updateAutomation,
  toggleAutomation,
  deleteAutomation,
};