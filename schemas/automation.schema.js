const { z } = require("zod");

const keywordSchema = z
  .string()
  .trim()
  .min(1, "Keyword cannot be empty")
  .max(100, "Keyword is too long")
  .transform((keyword) => keyword.toLowerCase());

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

const publicReplySchema = z
  .object({
    enabled: z.boolean(),

    message: z
      .string()
      .trim()
      .max(1000),
  })
  .strict();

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

    keywords: z
      .array(keywordSchema)
      .min(1)
      .max(20)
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
  if (
    data.publicReply.enabled &&
    !data.publicReply.message
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["publicReply", "message"],
      message: "Public reply message is required",
    });
  }

  if (
    data.message.includes("{{productLink}}") &&
    !data.productLink
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["productLink"],
      message: "Product link is required when using {{productLink}}",
    });
  }
};

const createAutomationSchema =
  automationFieldsSchema
    .extend({
      productLink: productLinkSchema.default(""),

      publicReply: publicReplySchema.default({
        enabled: false,
        message: "",
      }),

      isActive: z.boolean().default(false),
    })
    .superRefine(validateAutomationRules);

const updateAutomationSchema =
  automationFieldsSchema
    .partial()
    .refine(
      (data) => Object.keys(data).length > 0,
      {
        message: "At least one field must be provided",
      }
    );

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