const mongoose = require("mongoose");

const Conversation = require("../models/conversation.model");
const Automation = require("../models/automation.model");

const {
    getInstagramUserProfile,
    sendDirectMessage,
} = require("./instagram.service");

const {
    getSafeMetaError,
} = require("../utils/meta-error");

const PAYLOAD_PREFIX = "INSTAFLOW_GET_LINK:";

const CONVERSATION_RETENTION_MS =
    7 * 24 * 60 * 60 * 1000;

const MESSAGING_WINDOW_MS =
    24 * 60 * 60 * 1000;

// Create a conversation for a scheduled delivery
const createConversation = async (delivery, automation) => {
    const productLink = automation.productLink?.trim();

    if (!productLink) {
        throw new Error("Product link is missing");
    }

    if (!delivery.dmMessage?.trim()) {
        throw new Error("Link message is missing");
    }

    const conversation = await Conversation.findOneAndUpdate(
        {
            deliveryId: delivery._id,
        },
        {
            $setOnInsert: {
                instagramAccountId:
                    delivery.instagramAccountId,

                recipientId: delivery.recipientId,
                automationId: automation._id,
                deliveryId: delivery._id,
                commentId: delivery.commentId,

                username: delivery.username || null,

                productLink,
                linkMessage: delivery.dmMessage,

                status: "awaiting_interaction",

                expiresAt: new Date(
                    Date.now() + CONVERSATION_RETENTION_MS
                ),
            },
        },
        {
            upsert: true,
            new: true,
            runValidators: true,
            setDefaultsOnInsert: true,
        }
    );

    return conversation;
};

// Generate a unique button payload
const getConversationPayload = (conversationId) => {
    return `${PAYLOAD_PREFIX}${conversationId}`;
};

// Extract conversation ID from a button payload
const parseConversationPayload = (payload) => {
    if (
        typeof payload !== "string" ||
        !payload.startsWith(PAYLOAD_PREFIX)
    ) {
        return null;
    }

    const conversationId = payload.slice(
        PAYLOAD_PREFIX.length
    );

    if (
        !mongoose.isObjectIdOrHexString(conversationId)
    ) {
        return null;
    }

    return conversationId;
};

// Process a product link button interaction
const processConversationPostback = async (
    instagramAccountId,
    event
) => {
    const payload = event.postback?.payload;

    const conversationId =
        parseConversationPayload(payload);

    if (!conversationId) {
        return false;
    }

    const senderId = event.sender?.id;

    if (
        typeof senderId !== "string" ||
        !/^\d{1,50}$/.test(senderId) ||
        event.recipient?.id !== instagramAccountId ||
        instagramAccountId !==
            process.env.INSTAGRAM_ACCOUNT_ID
    ) {
        return false;
    }

    const now = new Date();

    const interactionTimestamp = Number(
        event.timestamp
    );

    // Validate the messaging window
    if (
        !Number.isFinite(interactionTimestamp) ||
        interactionTimestamp <= 0 ||
        interactionTimestamp > now.getTime() ||
        now.getTime() - interactionTimestamp >=
            MESSAGING_WINDOW_MS
    ) {
        console.warn("Invalid or expired interaction");
        return false;
    }

    // Atomically claim the conversation
    const conversation =
        await Conversation.findOneAndUpdate(
            {
                _id: conversationId,
                instagramAccountId,
                recipientId: senderId,

                status: "awaiting_interaction",

                expiresAt: {
                    $gt: now,
                },
            },
            {
                $set: {
                    status: "processing",
                    processingStartedAt: now,
                    lastInteractionAt: new Date(
                        interactionTimestamp
                    ),
                    error: null,
                },
            },
            {
                new: true,
            }
        ).lean();

    if (!conversation) {
        console.log(
            "Conversation unavailable or already processed"
        );

        return false;
    }

    const claimFilter = {
        _id: conversation._id,
        instagramAccountId,
        recipientId: senderId,
        status: "processing",
        processingStartedAt:
            conversation.processingStartedAt,
    };

    try {
        // Ensure the automation is still active
        const automation = await Automation.findOne({
            _id: conversation.automationId,
            instagramAccountId,
            isActive: true,
        }).lean();

        if (!automation) {
            await Conversation.updateOne(
                claimFilter,
                {
                    $set: {
                        status: "failed",
                        error: "Automation is no longer active",
                    },
                }
            );

            return false;
        }

        // Check follower status
        let isFollowing = null;
        let followerCheckedAt = null;

        try {
            const profile =
                await getInstagramUserProfile(senderId);

            if (
                typeof profile?.is_user_follow_business ===
                "boolean"
            ) {
                isFollowing =
                    profile.is_user_follow_business;

                followerCheckedAt = new Date();
            }
        } catch (error) {
            console.warn("Follower verification failed", {
                error: getSafeMetaError(error),
            });
        }

        await Conversation.updateOne(
            claimFilter,
            {
                $set: {
                    isFollowing,
                    followerCheckedAt,
                },
            }
        );

        // Personalize the requested link message
        let message = conversation.linkMessage;

        if (isFollowing === false) {
            message +=
                "\n\nFollow me for more affordable finds! 💕";
        }

        // Keep the original message if the additional
        // invitation exceeds the service limit
        if (Buffer.byteLength(message, "utf8") > 1000) {
            message = conversation.linkMessage;
        }

        // Recheck the messaging window before sending
        if (
            Date.now() - interactionTimestamp >=
            MESSAGING_WINDOW_MS
        ) {
            await Conversation.updateOne(
                claimFilter,
                {
                    $set: {
                        status: "expired",
                        error: "Messaging window expired",
                    },
                }
            );

            return false;
        }

        const response = await sendDirectMessage(
            senderId,
            message
        );

        if (
            typeof response?.message_id !== "string" ||
            !response.message_id.trim()
        ) {
            throw new Error(
                "Link delivery outcome is unconfirmed"
            );
        }

        // Record successful product link delivery
        await Conversation.updateOne(
            claimFilter,
            {
                $set: {
                    status: "completed",
                    linkMessageId: response.message_id,
                    linkSentAt: new Date(),
                    error: null,
                },
            }
        );

        console.log("Conversation completed", {
            conversationId: String(conversation._id),
            isFollowing,
        });

        return true;

    } catch (error) {
        const safeError = getSafeMetaError(error);

        await Conversation.updateOne(
            claimFilter,
            {
                $set: {
                    status: "failed",
                    error: safeError,
                },
            }
        );

        console.error("Conversation processing failed", {
            conversationId: String(conversation._id),
            error: safeError,
        });

        return false;
    }
};

module.exports = {
    createConversation,
    getConversationPayload,
    processConversationPostback,
};