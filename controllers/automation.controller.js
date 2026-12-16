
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

const DEFAULT_FOLLOW_INVITATION =
  "Hey bestie! 💕 I'd love to have you as part of my little community!\n\n" +
  "Follow me for more affordable finds, beauty recommendations and amazing deals. ✨\n\n" +
  "You can continue to your product link below.";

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

// Normalize existing public reply configurations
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

  const messages =
    existingMessages.length > 0
      ? existingMessages
      : legacyMessage
        ? [legacyMessage]
        : [];

  return {
    enabled: publicReply?.enabled ?? false,

    message: messages[0] ?? "",

    messages,
  };
};

// Normalize follower verification configuration
const normalizeFollowerVerification = (config) => {
  return {
    enabled: config?.enabled ?? false,

    openingMessage:
      config?.openingMessage ??
      "Hey {{username}}! 💗 Thanks for your interest! Tap below to get the product link.",

    buttonTitle:
      config?.buttonTitle ??
      "Get product link",

    // NEW: Preserve custom follow invitation
    followInvitationMessage:
      config?.followInvitationMessage ??
      DEFAULT_FOLLOW_INVITATION,
  };
};

// Normalize automation API responses
const normalizeAutomation = (automation) => {
  const data =
    typeof automation.toObject === "function"
      ? automation.toObject()
      : automation;

  return {
    ...data,

    triggerMode:
      data.triggerMode ?? "keyword",

    followerVerification:
      normalizeFollowerVerification(
        data.followerVerification
      ),

    publicReply: normalizePublicReply(
      data.publicReply
    ),
  };
};

// Construct a complete automation payload
const getAutomationPayload = (automation) => ({
  name: automation.name,

  mediaId: automation.mediaId,

  triggerMode:
    automation.triggerMode ?? "keyword",

  keywords: [...(automation.keywords ?? [])],

  message: automation.message,

  productLink: automation.productLink ?? "",

  followerVerification:
    normalizeFollowerVerification(
      automation.followerVerification
    ),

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

    const normalizedAutomations =
      automations.map(normalizeAutomation);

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

      data: normalizeAutomation(automation),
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

      data: normalizeAutomation(automation),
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

    // Retrieve the complete existing configuration
    const existingPayload =
      getAutomationPayload(automation);

    // Preserve existing fields omitted from updates
    const mergedPayload = {
      ...existingPayload,

      ...updates,

      // NEW: Merge nested follower verification fields
      followerVerification: {
        ...existingPayload.followerVerification,

        ...(updates.followerVerification ?? {}),
      },
    };

    // Clear keywords in any-comment mode
    if (mergedPayload.triggerMode === "any") {
      mergedPayload.keywords = [];
    }

    // Validate the complete merged automation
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

      data: normalizeAutomation(automation),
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
        validatedPayload.mediaId
      );

      if (!mediaOwned) {
        return invalidMediaResponse(res);
      }

      // Save normalized configurations.
      // Also upgrades legacy automation records.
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

      data: normalizeAutomation(automation),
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
