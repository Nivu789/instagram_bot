
const Automation = require("../models/automation.model");
const Delivery = require("../models/delivery.model");

const {
    sendPrivateReply,
    sendPrivateReplyWithButton,
    sendPublicReply,
} = require("./instagram.service");

const {
    getSafeMetaError,
} = require("../utils/meta-error");

const {
    createConversation,
    getConversationPayload,
} = require("./conversation.service");

const {
    processMessagingEvent,
} = require("./messaging.service");

const {
    renderTemplate,
    validateRenderedMessage,
    MAX_DM_LENGTH,
    MAX_PUBLIC_REPLY_LENGTH,
} = require("../utils/message-template");

const {
    shouldTriggerAutomation,
} = require("../utils/keyword-matcher");

const {
    getDMScheduledAt,
    getPublicReplyScheduledAt,
} = require("../utils/delivery-scheduler");

// Validate Instagram resource IDs
const isValidInstagramId = (value) =>
    typeof value === "string" &&
    /^\d{1,50}$/.test(value);

// Retrieve valid public reply templates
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

    if (messages.length > 0) {
        return [...new Set(messages)];
    }

    // Backward compatibility
    if (
        typeof publicReply.message === "string" &&
        publicReply.message.trim()
    ) {
        return [publicReply.message.trim()];
    }

    return [];
};

// Randomly select a configured public reply template
const selectPublicReplyTemplate = (publicReply) => {
    const templates = getPublicReplyTemplates(publicReply);

    if (templates.length === 0) {
        return null;
    }

    const randomIndex = Math.floor(
        Math.random() * templates.length
    );

    return templates[randomIndex];
};

// Process incoming Instagram webhook events
const processWebhook = async (body) => {
    if (
        !body ||
        body.object !== "instagram" ||
        !Array.isArray(body.entry)
    ) {
        return;
    }

    for (const entry of body.entry) {
        if (!entry || typeof entry !== "object") {
            continue;
        }

        const instagramAccountId = entry.id;

        // Validate connected Instagram account
        if (
            !isValidInstagramId(instagramAccountId) ||
            instagramAccountId !==
                process.env.INSTAGRAM_ACCOUNT_ID
        ) {
            continue;
        }

        // 1. Process comment events
        if (Array.isArray(entry.changes)) {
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

        // 2. Process incoming messaging events
        if (Array.isArray(entry.messaging)) {
            for (const event of entry.messaging) {
                try {
                    await processMessagingEvent(
                        instagramAccountId,
                        event
                    );
                } catch (error) {
                    console.error(
                        "Messaging event processing failed",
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

    // 1. Validate required fields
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

    // 2. Find active automation
    const automation = await Automation.findOne({
        instagramAccountId,
        mediaId,
        isActive: true,
    }).lean();

    if (!automation) {
        return;
    }

    // 3. Check trigger conditions
    if (!shouldTriggerAutomation(automation, text)) {
        return;
    }

    // 4. Generate the final DM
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

    const missingProductLink =
        /\{\{\s*productLink\s*\}\}/.test(
            automation.message
        ) && !automation.productLink?.trim();

    const isValid =
        validation.valid && !missingProductLink;

    // 5. Calculate scheduled delivery time
    const scheduledAt = isValid
        ? getDMScheduledAt()
        : null;

    // 6. Atomically create scheduled delivery
    let delivery;

    try {
        delivery = await Delivery.create({
            automationId: automation._id,
            instagramAccountId,
            commentId,
            mediaId,
            recipientId,

            username,
            commentText: text,

            dmMessage: isValid ? message : null,

            status: isValid ? "pending" : "failed",

            scheduledAt,
            processingStartedAt: null,

            error: isValid
                ? null
                : missingProductLink
                    ? "Product link is missing"
                    : validation.error,
        });
    } catch (error) {
        if (error.code === 11000) {
            console.log("Duplicate comment ignored");
            return;
        }

        throw error;
    }

    if (!isValid) {
        console.error("DM validation failed", {
            deliveryId: String(delivery._id),
            error: delivery.error,
        });

        return;
    }

    console.log("Private DM scheduled", {
        deliveryId: String(delivery._id),
        scheduledAt: scheduledAt.toISOString(),
    });
};

// Find the currently active automation
const getActiveAutomation = async (delivery) => {
    return Automation.findOne({
        _id: delivery.automationId,
        instagramAccountId: delivery.instagramAccountId,
        mediaId: delivery.mediaId,
        isActive: true,
    }).lean();
};

// Prepare optional public reply scheduling fields
const preparePublicReply = (automation, delivery) => {
    if (!automation.publicReply?.enabled) {
        return {
            "publicReply.status": "skipped",
        };
    }

    const selectedTemplate = selectPublicReplyTemplate(
        automation.publicReply
    );

    if (!selectedTemplate) {
        return {
            "publicReply.status": "failed",
            "publicReply.error":
                "No public reply messages configured",
        };
    }

    const message = renderTemplate(
        selectedTemplate,
        {
            username: delivery.username || "there",
        }
    );

    const validation = validateRenderedMessage(
        message,
        MAX_PUBLIC_REPLY_LENGTH
    );

    if (!validation.valid) {
        return {
            "publicReply.status": "failed",
            "publicReply.error": validation.error,
        };
    }

    return {
        "publicReply.status": "pending",
        "publicReply.template": selectedTemplate,
        "publicReply.message": message,
        "publicReply.scheduledAt":
            getPublicReplyScheduledAt(),
        "publicReply.processingStartedAt": null,
        "publicReply.error": null,
    };
};

// Process the next scheduled private DM
const processNextScheduledDM = async () => {
    const instagramAccountId =
        process.env.INSTAGRAM_ACCOUNT_ID;

    if (!isValidInstagramId(instagramAccountId)) {
        return false;
    }

    const now = new Date();

    // Atomically claim a due delivery
    const delivery = await Delivery.findOneAndUpdate(
        {
            instagramAccountId,
            status: "pending",
            processingStartedAt: null,
            scheduledAt: {
                $type: "date",
                $lte: now,
            },
        },
        {
            $set: {
                processingStartedAt: now,
            },
        },
        {
            new: true,
            sort: {
                scheduledAt: 1,
                _id: 1,
            },
        }
    ).lean();

    if (!delivery) {
        return false;
    }

    const claimFilter = {
        _id: delivery._id,
        instagramAccountId,
        status: "pending",
        processingStartedAt:
            delivery.processingStartedAt,
    };

    // Recheck whether automation is still active
    const automation = await getActiveAutomation(
        delivery
    );

    if (!automation) {
        await Delivery.updateOne(
            claimFilter,
            {
                $set: {
                    status: "failed",
                    error:
                        "Automation was disabled or deleted before delivery",
                },
            }
        );

        return true;
    }

    // Validate the stored message
    const validation = validateRenderedMessage(
        delivery.dmMessage || "",
        MAX_DM_LENGTH
    );

    if (!validation.valid) {
        await Delivery.updateOne(
            claimFilter,
            {
                $set: {
                    status: "failed",
                    error: validation.error,
                },
            }
        );

        return true;
    }

    let response;

    try {
        // NEW: Follower-aware interactive DM
        if (automation.followerVerification?.enabled) {
            const config =
                automation.followerVerification;

            // Render the opening message
            const openingMessage = renderTemplate(
                config.openingMessage || "",
                {
                    username:
                        delivery.username || "there",
                }
            );

            // Validate the rendered opening message
            const openingValidation =
                validateRenderedMessage(
                    openingMessage,
                    640
                );

            if (
                !openingValidation.valid ||
                openingMessage.length > 640
            ) {
                throw new Error(
                    "Invalid rendered opening message"
                );
            }

            // Validate the button title
            if (
                typeof config.buttonTitle !== "string" ||
                !config.buttonTitle.trim() ||
                config.buttonTitle.length > 20
            ) {
                throw new Error(
                    "Invalid product link button title"
                );
            }

            // Validate the final product link message
            if (
                !automation.productLink?.trim() ||
                !delivery.dmMessage.includes(
                    automation.productLink
                ) ||
                Buffer.byteLength(
                    delivery.dmMessage,
                    "utf8"
                ) > 1000
            ) {
                throw new Error(
                    "Invalid final product link message"
                );
            }

            // Create a persistent conversation
            const conversation =
                await createConversation(
                    delivery,
                    automation
                );

            // Send opening DM with interactive button
            response = await sendPrivateReplyWithButton(
                delivery.commentId,
                openingMessage,
                [
                    {
                        type: "postback",

                        title: config.buttonTitle,

                        payload: getConversationPayload(
                            conversation._id
                        ),
                    },
                ]
            );

            // Verify recipient ID consistency
            if (
                response?.recipient_id !==
                delivery.recipientId
            ) {
                console.warn(
                    "Private reply recipient ID mismatch or missing",
                    {
                        deliveryId: String(delivery._id),
                    }
                );
            }
        } else {
            // Standard automation:
            // Send the product link directly
            response = await sendPrivateReply(
                delivery.commentId,
                delivery.dmMessage
            );
        }
    } catch (error) {
        const safeError = getSafeMetaError(error);

        await Delivery.updateOne(
            claimFilter,
            {
                $set: {
                    status: "failed",
                    error: safeError,
                },
            }
        );

        console.error("Scheduled private DM failed", {
            deliveryId: String(delivery._id),
            error: safeError,
        });

        return true;
    }

    // Validate Meta's response
    if (
        typeof response?.message_id !== "string" ||
        !response.message_id.trim()
    ) {
        await Delivery.updateOne(
            claimFilter,
            {
                $set: {
                    status: "failed",
                    error:
                        "Instagram returned an unexpected response. Delivery outcome is unconfirmed.",
                },
            }
        );

        return true;
    }

    // Prepare the optional public reply
    let publicReplyFields;

    try {
        publicReplyFields = preparePublicReply(
            automation,
            delivery
        );
    } catch (error) {
        publicReplyFields = {
            "publicReply.status": "failed",
            "publicReply.error":
                "Unable to prepare public reply",
        };
    }

    // Record successful DM and schedule public reply
    // in a single atomic database update
    await Delivery.updateOne(
        claimFilter,
        {
            $set: {
                status: "sent",
                messageId: response.message_id,
                sentAt: new Date(),
                error: null,

                ...publicReplyFields,
            },
        }
    );

    console.log("Scheduled private DM sent", {
        deliveryId: String(delivery._id),
    });

    if (publicReplyFields["publicReply.scheduledAt"]) {
        console.log("Public reply scheduled", {
            deliveryId: String(delivery._id),
            scheduledAt:
                publicReplyFields[
                    "publicReply.scheduledAt"
                ].toISOString(),
        });
    }

    return true;
};

// Process the next scheduled public reply
const processNextScheduledPublicReply = async () => {
    const instagramAccountId =
        process.env.INSTAGRAM_ACCOUNT_ID;

    if (!isValidInstagramId(instagramAccountId)) {
        return false;
    }

    const now = new Date();

    // Atomically claim a due public reply
    const delivery = await Delivery.findOneAndUpdate(
        {
            instagramAccountId,
            status: "sent",

            "publicReply.status": "pending",
            "publicReply.processingStartedAt": null,

            "publicReply.scheduledAt": {
                $type: "date",
                $lte: now,
            },
        },
        {
            $set: {
                "publicReply.processingStartedAt": now,
            },
        },
        {
            new: true,
            sort: {
                "publicReply.scheduledAt": 1,
                _id: 1,
            },
        }
    ).lean();

    if (!delivery) {
        return false;
    }

    const claimFilter = {
        _id: delivery._id,
        instagramAccountId,
        status: "sent",
        "publicReply.status": "pending",
        "publicReply.processingStartedAt":
            delivery.publicReply.processingStartedAt,
    };

    // Recheck current automation configuration
    const automation = await getActiveAutomation(
        delivery
    );

    if (!automation?.publicReply?.enabled) {
        await Delivery.updateOne(
            claimFilter,
            {
                $set: {
                    "publicReply.status": "skipped",
                    "publicReply.error": null,
                },
            }
        );

        return true;
    }

    const message = delivery.publicReply.message;

    const validation = validateRenderedMessage(
        message || "",
        MAX_PUBLIC_REPLY_LENGTH
    );

    if (!validation.valid) {
        await Delivery.updateOne(
            claimFilter,
            {
                $set: {
                    "publicReply.status": "failed",
                    "publicReply.error": validation.error,
                },
            }
        );

        return true;
    }

    let response;

    try {
        response = await sendPublicReply(
            delivery.commentId,
            message
        );
    } catch (error) {
        const safeError = getSafeMetaError(error);

        await Delivery.updateOne(
            claimFilter,
            {
                $set: {
                    "publicReply.status": "failed",
                    "publicReply.error": safeError,
                },
            }
        );

        console.error("Scheduled public reply failed", {
            deliveryId: String(delivery._id),
            error: safeError,
        });

        return true;
    }

    // Validate Meta's response
    if (
        typeof response?.id !== "string" ||
        !response.id.trim()
    ) {
        await Delivery.updateOne(
            claimFilter,
            {
                $set: {
                    "publicReply.status": "failed",
                    "publicReply.error":
                        "Instagram returned an unexpected response. Reply outcome is unconfirmed.",
                },
            }
        );

        return true;
    }

    // Record successful public reply
    await Delivery.updateOne(
        claimFilter,
        {
            $set: {
                "publicReply.status": "sent",
                "publicReply.replyId": response.id,
                "publicReply.sentAt": new Date(),
                "publicReply.error": null,
            },
        }
    );

    console.log("Scheduled public reply sent", {
        deliveryId: String(delivery._id),
    });

    return true;
};

module.exports = {
    processWebhook,
    processNextScheduledDM,
    processNextScheduledPublicReply,
};
