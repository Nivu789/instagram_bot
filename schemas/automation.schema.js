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

// NEW: Individual public reply template
const publicReplyMessageSchema = z
  .string()
  .trim()
  .min(1, "Public reply message cannot be empty")
  .max(1000, "Public reply message is too long");

// UPDATED: Support multiple public reply templates
const publicReplySchema = z
  .object({
    enabled: z.boolean(),

    // Legacy field for backward compatibility
    message: z
      .string()
      .trim()
      .max(1000)
      .optional(),

    // NEW: Multiple reply templates
    messages: z
      .array(publicReplyMessageSchema)
      .max(10, "Maximum 10 public reply messages")
      .refine(
        (messages) =>
          new Set(messages).size === messages.length,
        {
          message: "Duplicate public reply messages are not allowed",
        }
      )
      .optional(),
  })
  .strict()
  .transform((publicReply) => {
    // Explicitly provided messages take priority.
    // Fall back to the legacy message only when
    // the messages field is absent.
    const messages =
      publicReply.messages ??
      (publicReply.message
        ? [publicReply.message]
        : []);

    return {
      enabled: publicReply.enabled,

      // Keep the first template in the legacy field
      // for compatibility with older consumers.
      message: messages[0] ?? "",

      messages,
    };
  });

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

    publicReply: publicReplySchema,

    isActive: z.boolean(),
  })
  .strict();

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

  // UPDATED: Validate multiple public reply templates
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

  // Validate product link placeholder
  if (
    /\{\{\s*productLink\s*\}\}/.test(data.message) &&
    !data.productLink
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["productLink"],
      message:
        "Product link is required when using {{productLink}}",
    });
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

      productLink: productLinkSchema.default(""),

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
const updateAutomationSchema =
  automationFieldsSchema
    .partial()
    .refine(
      (data) => Object.keys(data).length > 0,
      {
        message: "At least one field must be provided",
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