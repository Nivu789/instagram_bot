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

// NEW: Normalize existing public reply configurations
const normalizePublicReply = (publicReply) => {
  const legacyMessage =
    typeof publicReply?.message === "string"
      ? publicReply.message.trim()
      : "";

  const existingMessages = Array.isArray(
    publicReply?.messages
  )
    ? [...publicReply.messages]
    : [];

  // Prioritize multiple templates.
  // Fall back to the legacy message for older records.
  const messages =
    existingMessages.length > 0
      ? existingMessages
      : legacyMessage
        ? [legacyMessage]
        : [];

  return {
    enabled: publicReply?.enabled ?? false,

    // Maintain backward compatibility
    message: messages[0] ?? "",

    messages,
  };
};

// NEW: Construct a complete automation payload
const getAutomationPayload = (automation) => ({
  name: automation.name,

  mediaId: automation.mediaId,

  triggerMode:
    automation.triggerMode ?? "keyword",

  keywords: [...(automation.keywords ?? [])],

  message: automation.message,

  productLink: automation.productLink ?? "",

  publicReply: normalizePublicReply(
    automation.publicReply
  ),

  isActive: automation.isActive,
});

// Get all automations
const getAutomations = async (req, res, next) => {
  try {
    const automations = await Automation.find(
      accountFilter()
    )
      .sort({ createdAt: -1 })
      .lean();

    const normalizedAutomations = automations.map(
      (automation) => ({
        ...automation,

        triggerMode:
          automation.triggerMode ?? "keyword",

        publicReply: normalizePublicReply(
          automation.publicReply
        ),
      })
    );

    return res.status(200).json({
      success: true,
      data: normalizedAutomations,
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

      data: {
        ...automation,

        triggerMode:
          automation.triggerMode ?? "keyword",

        publicReply: normalizePublicReply(
          automation.publicReply
        ),
      },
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

    // Preserve existing configuration, including
    // all public reply templates.
    const mergedPayload = {
      ...getAutomationPayload(automation),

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
      const validatedPayload =
        createAutomationSchema.parse({
          ...getAutomationPayload(automation),

          isActive: true,
        });

      const mediaOwned = await verifyMediaOwnership(
        automation.mediaId
      );

      if (!mediaOwned) {
        return invalidMediaResponse(res);
      }

      // Save the normalized configuration.
      // This also upgrades legacy reply configurations.
      automation.set(validatedPayload);
    } else {
      automation.isActive = false;
    }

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