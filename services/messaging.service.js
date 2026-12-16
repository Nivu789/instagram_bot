
const {
    processConversationPostback,
    isConversationPayload,
} = require("./conversation.service");

const isValidInstagramId = (value) =>
    typeof value === "string" &&
    /^\d{1,50}$/.test(value);

// Process an individual messaging event
const processMessagingEvent = async (
    instagramAccountId,
    event
) => {
    if (!event || typeof event !== "object") {
        return;
    }

    const senderId = event.sender?.id;
    const recipientId = event.recipient?.id;

    // Validate sender and recipient
    if (
        !isValidInstagramId(senderId) ||
        !isValidInstagramId(recipientId)
    ) {
        return;
    }

    // Ignore outgoing message echoes
    if (
        event.message?.is_echo ||
        senderId === instagramAccountId
    ) {
        return;
    }

    // Validate connected Instagram account
    if (
        recipientId !== instagramAccountId ||
        instagramAccountId !==
            process.env.INSTAGRAM_ACCOUNT_ID
    ) {
        return;
    }

    // 1. Handle button postbacks
    if (event.postback) {
        const payload = event.postback.payload;

        if (
            typeof payload !== "string" ||
            !payload.trim()
        ) {
            return;
        }

        console.log("Instagram postback received", {
            hasPayload: true,
        });

        // Handle all supported InstaFlow
        // conversation button interactions
        if (isConversationPayload(payload)) {
            await processConversationPostback(
                instagramAccountId,
                event
            );

            return;
        }

        console.log("Unrecognized postback ignored");

        return;
    }

    // 2. Handle quick reply interactions
    if (event.message?.quick_reply) {
        console.log("Instagram quick reply received", {
            hasPayload:
                typeof event.message.quick_reply.payload ===
                "string",
        });

        return;
    }

    // 3. Handle incoming text messages
    if (typeof event.message?.text === "string") {
        console.log("Instagram text message received", {
            hasMessageId:
                typeof event.message.mid === "string",
            textLength: event.message.text.length,
        });

        return;
    }

    // 4. Handle attachments
    if (Array.isArray(event.message?.attachments)) {
        console.log("Instagram attachment received", {
            attachmentCount:
                event.message.attachments.length,
        });
    }
};

module.exports = {
    processMessagingEvent,
};
