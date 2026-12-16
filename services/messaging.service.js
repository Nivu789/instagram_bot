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

    // Ensure the message belongs to our connected account
    if (recipientId !== instagramAccountId) {
        return;
    }

    // Handle button postbacks
    if (event.postback) {
        console.log("Instagram postback received", {
            hasPayload:
                typeof event.postback.payload === "string",
        });

        return;
    }

    // Handle quick reply interactions
    if (event.message?.quick_reply) {
        console.log("Instagram quick reply received", {
            hasPayload:
                typeof event.message.quick_reply.payload ===
                "string",
        });

        return;
    }

    // Handle incoming text messages
    if (typeof event.message?.text === "string") {
        console.log("Instagram text message received", {
            hasMessageId:
                typeof event.message.mid === "string",
            textLength: event.message.text.length,
        });

        return;
    }

    // Handle attachments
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