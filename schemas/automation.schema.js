
const { z } = require("zod");

const {
  normalizeText,
} = require("../utils/keyword-matcher");

const keywordSchema = z
  .string()
  .trim()
  .min(1, "Keyword cannot be empty")
  .max(100, "Keyword is too long")
  .transform((keyword) => keyword.toLowerCase())
  .refine(
    (keyword) => normalizeText(keyword).length > 0,
    {
      message: "Keyword must contain letters or numbers",
    }
  );

const triggerModeSchema = z.enum(["keyword", "any"]);

const productLinkSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (value) => {
      if (!value) return true;

      try {
        const url = new URL(value);

        return (
          ["http:", "https:"].includes(url.protocol) &&
          !url.username &&
          !url.password
        );
      } catch {
        return false;
      }
    },
    {
      message: "Product link must be a valid HTTP or HTTPS URL",
    }
  );

// Default follower verification configuration
const DEFAULT_FOLLOWER_VERIFICATION = {
  enabled: false,

  openingMessage:
    "Hey {{username}}! 💗 Thanks for your interest! Tap below to get the product link.",

  buttonTitle: "Get product link",

  // NEW: Default follow invitation
  followInvitationMessage:
    "Hey bestie! 💕 I'd love to have you as part of my little community!\n\n" +
    "Follow me for more affordable finds, beauty recommendations and amazing deals. ✨\n\n" +
    "You can continue to your product link below.",
};

// Follower verification configuration
const followerVerificationSchema = z
  .object({
    enabled: z.boolean(),

    openingMessage: z
      .string()
      .trim()
      .max(640, "Opening message is too long")
      .default(
        DEFAULT_FOLLOWER_VERIFICATION.openingMessage
      ),

    buttonTitle: z
      .string()
      .trim()
      .max(20, "Button title cannot exceed 20 characters")
      .default(
        DEFAULT_FOLLOWER_VERIFICATION.buttonTitle
      ),

    // NEW: Configurable follow invitation
    followInvitationMessage: z
      .string()
      .trim()
      .max(
        640,
        "Follow invitation message cannot exceed 640 characters"
      )
      .default(
        DEFAULT_FOLLOWER_VERIFICATION.followInvitationMessage
      ),
  })
  .strict();

// Individual public reply template
const publicReplyMessageSchema = z
  .string()
  .trim()
  .min(1, "Public reply message cannot be empty")
  .max(1000, "Public reply message is too long");

// Multiple public reply templates
const publicReplySchema = z
  .object({
    enabled: z.boolean(),

    // Legacy field for backward compatibility
    message: z
      .string()
      .trim()
      .max(1000)
      .optional(),

    messages: z
      .array(publicReplyMessageSchema)
      .max(10, "Maximum 10 public reply messages")
      .refine(
        (messages) =>
          new Set(messages).size === messages.length,
        {
          message:
            "Duplicate public reply messages are not allowed",
        }
      )
      .optional(),
  })
  .strict()
  .transform((publicReply) => {
    const messages =
      publicReply.messages ??
      (publicReply.message
        ? [publicReply.message]
        : []);

    return {
      enabled: publicReply.enabled,

      // Preserve legacy compatibility
      message: messages[0] ?? "",

      messages,
    };
  });

// Common automation fields
const automationFieldsSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3)
      .max(100),

    mediaId: z
      .string()
      .regex(/^\d+$/, "Invalid Instagram media ID")
      .max(50),

    triggerMode: triggerModeSchema,

    keywords: z
      .array(keywordSchema)
      .max(20, "Maximum 20 keywords")
      .transform((keywords) => [
        ...new Set(keywords),
      ]),

    message: z
      .string()
      .trim()
      .min(1)
      .max(1000),

    productLink: productLinkSchema,

    followerVerification:
      followerVerificationSchema,

    publicReply: publicReplySchema,

    isActive: z.boolean(),
  })
  .strict();

// Cross-field automation validation
const validateAutomationRules = (data, ctx) => {
  // Keywords are required only in keyword mode
  if (
    data.triggerMode === "keyword" &&
    data.keywords.length === 0
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["keywords"],
      message: "Add at least one keyword",
    });
  }

  // Validate public reply templates
  if (
    data.publicReply.enabled &&
    data.publicReply.messages.length === 0
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["publicReply", "messages"],
      message: "Add at least one public reply message",
    });
  }

  // Check whether final message uses product link
  const hasProductLinkPlaceholder =
    /\{\{\s*productLink\s*\}\}/.test(
      data.message
    );

  // Validate product link placeholder
  if (
    hasProductLinkPlaceholder &&
    !data.productLink
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["productLink"],
      message:
        "Product link is required when using {{productLink}}",
    });
  }

  // Validate follower verification configuration
  const followerVerification =
    data.followerVerification;

  if (followerVerification?.enabled) {
    // Product link must be configured
    if (
      !data.productLink &&
      !hasProductLinkPlaceholder
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["productLink"],
        message:
          "Product link is required when follower verification is enabled",
      });
    }

    // Opening message must not be empty
    if (!followerVerification.openingMessage) {
      ctx.addIssue({
        code: "custom",
        path: [
          "followerVerification",
          "openingMessage",
        ],
        message: "Opening message is required",
      });
    }

    // Button title must not be empty
    if (!followerVerification.buttonTitle) {
      ctx.addIssue({
        code: "custom",
        path: [
          "followerVerification",
          "buttonTitle",
        ],
        message: "Button title is required",
      });
    }

    // NEW: Follow invitation must not be empty
    if (!followerVerification.followInvitationMessage) {
      ctx.addIssue({
        code: "custom",
        path: [
          "followerVerification",
          "followInvitationMessage",
        ],
        message: "Follow invitation message is required",
      });
    }

    // NEW: Follow invitation supports plain text only
    if (
      /\{\{[\s\S]*?\}\}/.test(
        followerVerification.followInvitationMessage
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: [
          "followerVerification",
          "followInvitationMessage",
        ],
        message:
          "Follow invitation message must not contain template placeholders",
      });
    }

    // Product link belongs in the final DM
    if (
      /\{\{\s*productLink\s*\}\}/.test(
        followerVerification.openingMessage
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: [
          "followerVerification",
          "openingMessage",
        ],
        message:
          "Use {{productLink}} in the final DM instead of the opening message",
      });
    }

    // Final message must contain product link
    if (!hasProductLinkPlaceholder) {
      ctx.addIssue({
        code: "custom",
        path: ["message"],
        message:
          "Final DM must contain {{productLink}} when follower verification is enabled",
      });
    }
  }
};

// Create automation
const createAutomationSchema =
  automationFieldsSchema
    .extend({
      triggerMode:
        triggerModeSchema.default("keyword"),

      keywords:
        automationFieldsSchema.shape.keywords.default([]),

      productLink:
        productLinkSchema.default(""),

      // Disabled by default
      followerVerification:
        followerVerificationSchema.default(
          DEFAULT_FOLLOWER_VERIFICATION
        ),

      publicReply: publicReplySchema.default({
        enabled: false,
        message: "",
        messages: [],
      }),

      isActive: z.boolean().default(false),
    })
    .superRefine(validateAutomationRules)
    .transform((data) => ({
      ...data,

      // Remove unnecessary keywords in any-comment mode
      keywords:
        data.triggerMode === "any"
          ? []
          : data.keywords,
    }));

// Update automation
// Update automation
const updateAutomationSchema =
  automationFieldsSchema
    .partial()
    .extend({
      followerVerification: z
        .object({
          enabled: z.boolean().optional(),

          openingMessage: z
            .string()
            .trim()
            .max(640, "Opening message is too long")
            .optional(),

          buttonTitle: z
            .string()
            .trim()
            .max(
              20,
              "Button title cannot exceed 20 characters"
            )
            .optional(),

          followInvitationMessage: z
            .string()
            .trim()
            .max(
              640,
              "Follow invitation message cannot exceed 640 characters"
            )
            .optional(),
        })
        .strict()
        .refine(
          (config) => Object.keys(config).length > 0,
          {
            message:
              "Provide at least one follower verification field",
          }
        )
        .optional(),
    })
    .refine(
      (data) => Object.keys(data).length > 0,
      {
        message:
          "At least one field must be provided",
      }
    );

// Toggle automation
const toggleAutomationSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

module.exports = {
  createAutomationSchema,
  updateAutomationSchema,
  toggleAutomationSchema,
};
