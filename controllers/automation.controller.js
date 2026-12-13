const mongoose = require("mongoose");

const Automation = require("../models/automation.model");

const {
  createAutomationSchema,
  updateAutomationSchema,
  toggleAutomationSchema,
} = require("../schemas/automation.schema");

const {
  verifyMediaOwnership,
} = require("../services/instagram.service");

const accountFilter = () => ({
  instagramAccountId:
    process.env.INSTAGRAM_ACCOUNT_ID,
});

const validateId = (id) =>
  mongoose.isObjectIdOrHexString(id);

const invalidIdResponse = (res) =>
  res.status(400).json({
    success: false,
    message: "Invalid automation ID",
  });

const notFoundResponse = (res) =>
  res.status(404).json({
    success: false,
    message: "Automation not found",
  });

const invalidMediaResponse = (res) =>
  res.status(400).json({
    success: false,
    message:
      "Media does not belong to the configured Instagram account",
  });

// Get all automations
const getAutomations = async (req, res, next) => {
  try {
    const automations = await Automation.find(
      accountFilter()
    )
      .sort({ createdAt: -1 })
      .lean();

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
    if (!validateId(req.params.id)) {
      return invalidIdResponse(res);
    }

    const automation = await Automation.findOne({
      _id: req.params.id,
      ...accountFilter(),
    }).lean();

    if (!automation) {
      return notFoundResponse(res);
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
    const payload =
      createAutomationSchema.parse(req.body);

    const mediaOwned = await verifyMediaOwnership(
      payload.mediaId
    );

    if (!mediaOwned) {
      return invalidMediaResponse(res);
    }

    const automation = await Automation.create({
      ...payload,

      // Clear keywords in any-comment mode
      keywords:
        payload.triggerMode === "any"
          ? []
          : payload.keywords,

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
    if (!validateId(req.params.id)) {
      return invalidIdResponse(res);
    }

    const updates =
      updateAutomationSchema.parse(req.body);

    const automation = await Automation.findOne({
      _id: req.params.id,
      ...accountFilter(),
    });

    if (!automation) {
      return notFoundResponse(res);
    }

    // Merge existing fields with submitted updates
    const mergedPayload = {
      name: automation.name,
      mediaId: automation.mediaId,

      // Backward compatibility
      triggerMode:
        automation.triggerMode ?? "keyword",

      keywords: [...(automation.keywords ?? [])],

      message: automation.message,
      productLink: automation.productLink ?? "",

      publicReply: {
        enabled:
          automation.publicReply?.enabled ?? false,

        message:
          automation.publicReply?.message ?? "",
      },

      isActive: automation.isActive,

      ...updates,
    };

    // Clear keywords in any-comment mode
    if (mergedPayload.triggerMode === "any") {
      mergedPayload.keywords = [];
    }

    // Validate the complete automation
    const validatedPayload =
      createAutomationSchema.parse(mergedPayload);

    const mediaChanged =
      validatedPayload.mediaId !== automation.mediaId;

    const beingActivated =
      validatedPayload.isActive &&
      !automation.isActive;

    if (mediaChanged || beingActivated) {
      const mediaOwned = await verifyMediaOwnership(
        validatedPayload.mediaId
      );

      if (!mediaOwned) {
        return invalidMediaResponse(res);
      }
    }

    automation.set(validatedPayload);

    await automation.save();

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
    if (!validateId(req.params.id)) {
      return invalidIdResponse(res);
    }

    const { isActive } =
      toggleAutomationSchema.parse(req.body);

    const automation = await Automation.findOne({
      _id: req.params.id,
      ...accountFilter(),
    });

    if (!automation) {
      return notFoundResponse(res);
    }

    // Validate before enabling
    if (isActive) {
      createAutomationSchema.parse({
        name: automation.name,
        mediaId: automation.mediaId,

        // Support both trigger modes
        triggerMode:
          automation.triggerMode ?? "keyword",

        keywords: [...(automation.keywords ?? [])],

        message: automation.message,
        productLink: automation.productLink ?? "",

        publicReply: {
          enabled:
            automation.publicReply?.enabled ?? false,

          message:
            automation.publicReply?.message ?? "",
        },

        isActive: true,
      });

      const mediaOwned = await verifyMediaOwnership(
        automation.mediaId
      );

      if (!mediaOwned) {
        return invalidMediaResponse(res);
      }
    }

    automation.isActive = isActive;

    await automation.save();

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
    if (!validateId(req.params.id)) {
      return invalidIdResponse(res);
    }

    const automation = await Automation.findOneAndDelete({
      _id: req.params.id,
      ...accountFilter(),
    });

    if (!automation) {
      return notFoundResponse(res);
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