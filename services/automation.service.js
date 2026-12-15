const Automation = require("../models/automation.model");
const Delivery = require("../models/delivery.model");

const {
    sendPrivateReply,
    sendPublicReply,
} = require("./instagram.service");

const {
    getSafeMetaError,
} = require("../utils/meta-error");

const {
    renderTemplate,
    validateRenderedMessage,
    MAX_DM_LENGTH,
    MAX_PUBLIC_REPLY_LENGTH,
} = require("../utils/message-template");

const {
    shouldTriggerAutomation,
} = require("../utils/keyword-matcher");

// Validate Instagram resource IDs
const isValidInstagramId = (value) =>
    typeof value === "string" &&
    /^\d{1,50}$/.test(value);

// NEW: Retrieve valid public reply templates
const getPublicReplyTemplates = (publicReply) => {
    if (!publicReply) {
        return [];
    }

    const messages = Array.isArray(publicReply.messages)
        ? publicReply.messages
            .filter(
                (message) =>
                    typeof message === "string" &&
                    message.trim().length > 0
            )
            .map((message) => message.trim())
        : [];

    // Prioritize multiple reply templates
    if (messages.length > 0) {
        return [...new Set(messages)];
    }

    // Fall back to legacy single-message configuration
    if (
        typeof publicReply.message === "string" &&
        publicReply.message.trim()
    ) {
        return [publicReply.message.trim()];
    }

    return [];
};

// NEW: Randomly select a public reply template
const selectPublicReplyTemplate = (publicReply) => {
    const templates = getPublicReplyTemplates(
        publicReply
    );

    if (templates.length === 0) {
        return null;
    }

    const randomIndex = Math.floor(
        Math.random() * templates.length
    );

    return templates[randomIndex];
};

// Process incoming webhook
const processWebhook = async (body) => {
    if (
        !body ||
        body.object !== "instagram" ||
        !Array.isArray(body.entry)
    ) {
        return;
    }

    for (const entry of body.entry) {
        if (
            !entry ||
            typeof entry !== "object"
        ) {
            continue;
        }

        const instagramAccountId = entry.id;

        if (
            !isValidInstagramId(instagramAccountId) ||
            instagramAccountId !==
                process.env.INSTAGRAM_ACCOUNT_ID ||
            !Array.isArray(entry.changes)
        ) {
            continue;
        }

        for (const change of entry.changes) {
            if (
                !change ||
                change.field !== "comments" ||
                !change.value ||
                typeof change.value !== "object"
            ) {
                continue;
            }

            try {
                await processComment(
                    instagramAccountId,
                    change.value
                );
            } catch (error) {
                console.error(
                    "Comment processing failed",
                    {
                        name: error.name,
                        code:
                            typeof error.code === "number"
                                ? error.code
                                : undefined,
                    }
                );
            }
        }
    }
};

// Process individual Instagram comment
const processComment = async (
    instagramAccountId,
    comment
) => {
    const commentId = comment.id;
    const mediaId = comment.media?.id;
    const recipientId = comment.from?.id;

    const username =
        typeof comment.from?.username === "string"
            ? comment.from.username
            : "there";

    const text =
        typeof comment.text === "string"
            ? comment.text
            : "";

    // Validate required fields
    if (
        !isValidInstagramId(commentId) ||
        !isValidInstagramId(mediaId) ||
        !isValidInstagramId(recipientId)
    ) {
        return;
    }

    // Ignore comments from our own account
    if (recipientId === instagramAccountId) {
        return;
    }

    // 1. Find active automation for this media
    const automation = await Automation.findOne({
        instagramAccountId,
        mediaId,
        isActive: true,
    }).lean();

    if (!automation) {
        return;
    }

    // Check whether this comment should trigger the automation
    if (!shouldTriggerAutomation(automation, text)) {
        return;
    }

    // 2. Atomically claim the comment
    let delivery;

    try {
        delivery = await Delivery.create({
            automationId: automation._id,
            instagramAccountId,
            commentId,
            mediaId,
            recipientId,
            status: "pending",
        });
    } catch (error) {
        if (error.code === 11000) {
            console.log("Duplicate comment ignored");
            return;
        }

        throw error;
    }

    // 3. Generate the final DM
    const message = renderTemplate(
        automation.message,
        {
            username,
            productLink: automation.productLink || "",
        }
    );

    const validation = validateRenderedMessage(
        message,
        MAX_DM_LENGTH
    );

    // Validate required product link
    const missingProductLink =
        /\{\{\s*productLink\s*\}\}/.test(
            automation.message
        ) && !automation.productLink?.trim();

    if (!validation.valid || missingProductLink) {
        await Delivery.findByIdAndUpdate(
            delivery._id,
            {
                status: "failed",
                error: missingProductLink
                    ? "Product link is missing"
                    : validation.error,
            }
        );

        return;
    }

    // 4. Send private reply
    let response;

    try {
        response = await sendPrivateReply(
            commentId,
            message
        );
    } catch (error) {
        const safeError = getSafeMetaError(error);

        await Delivery.findByIdAndUpdate(
            delivery._id,
            {
                status: "failed",
                error: safeError,
            }
        );

        console.error("Private reply failed", {
            deliveryId: String(delivery._id),
            error: safeError,
        });

        return;
    }

    // 5. Validate Meta's response
    if (
        typeof response?.message_id !== "string" ||
        !response.message_id.trim()
    ) {
        await Delivery.findByIdAndUpdate(
            delivery._id,
            {
                status: "failed",
                error:
                    "Instagram returned an unexpected response. Delivery outcome is unconfirmed.",
            }
        );

        return;
    }

    // 6. Record successful DM
    await Delivery.findByIdAndUpdate(
        delivery._id,
        {
            status: "sent",
            messageId: response.message_id,
            sentAt: new Date(),
            error: null,
        }
    );

    console.log("Private reply sent", {
        deliveryId: String(delivery._id),
    });

    // 7. Process optional public reply independently
    try {
        await processPublicReply(
            automation,
            delivery,
            commentId,
            username
        );
    } catch (error) {
        console.error(
            "Public reply processing failed",
            {
                deliveryId: String(delivery._id),
                name: error.name,
            }
        );
    }
};

// Process public comment reply
const processPublicReply = async (
    automation,
    delivery,
    commentId,
    username
) => {
    if (!automation.publicReply?.enabled) {
        return;
    }

    // NEW: Randomly select a public reply template
    const selectedTemplate =
        selectPublicReplyTemplate(
            automation.publicReply
        );

    // Handle missing reply configuration
    if (!selectedTemplate) {
        await Delivery.findByIdAndUpdate(
            delivery._id,
            {
                "publicReply.status": "failed",
                "publicReply.error":
                    "No public reply messages configured",
            }
        );

        return;
    }

    // Render the selected template
    const message = renderTemplate(
        selectedTemplate,
        {
            username,
        }
    );

    const validation = validateRenderedMessage(
        message,
        MAX_PUBLIC_REPLY_LENGTH
    );

    if (!validation.valid) {
        await Delivery.findByIdAndUpdate(
            delivery._id,
            {
                "publicReply.status": "failed",
                "publicReply.error": validation.error,
            }
        );

        return;
    }

    // Mark public reply as pending
    // NEW: Store selected template and rendered message
    await Delivery.findByIdAndUpdate(
        delivery._id,
        {
            "publicReply.status": "pending",
            "publicReply.error": null,
            "publicReply.template": selectedTemplate,
            "publicReply.message": message,
        }
    );

    let response;

    try {
        response = await sendPublicReply(
            commentId,
            message
        );
    } catch (error) {
        const safeError = getSafeMetaError(error);

        await Delivery.findByIdAndUpdate(
            delivery._id,
            {
                "publicReply.status": "failed",
                "publicReply.error": safeError,
            }
        );

        console.error("Public reply failed", {
            deliveryId: String(delivery._id),
            error: safeError,
        });

        return;
    }

    // Validate public reply response
    if (
        typeof response?.id !== "string" ||
        !response.id.trim()
    ) {
        await Delivery.findByIdAndUpdate(
            delivery._id,
            {
                "publicReply.status": "failed",
                "publicReply.error":
                    "Instagram returned an unexpected response. Reply outcome is unconfirmed.",
            }
        );

        return;
    }

    // Record successful public reply
    await Delivery.findByIdAndUpdate(
        delivery._id,
        {
            "publicReply.status": "sent",
            "publicReply.replyId": response.id,
            "publicReply.sentAt": new Date(),
            "publicReply.error": null,
        }
    );

    console.log("Public reply sent", {
        deliveryId: String(delivery._id),
    });
};

module.exports = {
    processWebhook,
};