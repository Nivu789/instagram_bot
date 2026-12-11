const Automation = require("../models/automation.model");
const Delivery = require("../models/delivery.model");

const {
  sendPrivateReply,
  sendPublicReply,
} = require("./instagram.service");

const processWebhook = async (body) => {
  if (body.object !== "instagram") return;

  for (const entry of body.entry || []) {
    const instagramAccountId = entry.id;

    if (
      instagramAccountId !== process.env.INSTAGRAM_ACCOUNT_ID
    ) {
      continue;
    }

    for (const change of entry.changes || []) {
      if (change.field !== "comments") continue;

      try {
        await processComment(
          instagramAccountId,
          change.value
        );
      } catch (error) {
        console.error(
          "Comment processing failed:",
          error.message
        );
      }
    }
  }
};

const processComment = async (
  instagramAccountId,
  comment
) => {
  const commentId = comment.id;
  const mediaId = comment.media?.id;
  const recipientId = comment.from?.id;
  const username = comment.from?.username;
  const text = comment.text?.trim().toLowerCase();

  if (!commentId || !mediaId || !recipientId || !text) {
    return;
  }

  // Ignore comments from our own Instagram account
  if (recipientId === instagramAccountId) return;

  // 1. Find the active automation
  const automation = await Automation.findOne({
    instagramAccountId,
    mediaId,
    isActive: true,
    keywords: text,
  });

  if (!automation) return;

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
      console.log("Duplicate comment ignored:", commentId);
      return;
    }

    throw error;
  }

  // 3. Generate the custom message
  const message = generateMessage(automation, {
    username,
  });

  // 4. Send the private reply
  let response;

  try {
    response = await sendPrivateReply(
      commentId,
      message
    );
  } catch (error) {
    const errorMessage =
      error.response?.data?.error?.message ||
      error.message;

    await Delivery.findByIdAndUpdate(delivery._id, {
      status: "failed",
      error: errorMessage,
    });

    console.error("DM failed:", errorMessage);

    return;
  }

  // 5. Record the successful API response
  await Delivery.findByIdAndUpdate(delivery._id, {
    status: "sent",
    messageId: response.message_id,
    sentAt: new Date(),
    error: null,
  });

  await processPublicReply(
  automation,
  delivery,
  commentId,
  username
);

  console.log("DM sent successfully:", {
    automationId: automation._id,
    commentId,
    recipientId,
    messageId: response.message_id,
  });
};

const generateMessage = (automation, user) => {
  const variables = {
    productLink: automation.productLink || "",
    username: user.username || "there",
  };

  return automation.message.replace(
    /\{\{(productLink|username)\}\}/g,
    (_, key) => variables[key]
  );
};


const processPublicReply = async (
  automation,
  delivery,
  commentId,
  username
) => {
  if (
    !automation.publicReply?.enabled ||
    !automation.publicReply?.message?.trim()
  ) {
    return;
  }

  const message = automation.publicReply.message.replace(
    /\{\{username\}\}/g,
    () => username || "there"
  );

  await Delivery.findByIdAndUpdate(delivery._id, {
    "publicReply.status": "pending",
  });

  let response;

  try {
    response = await sendPublicReply(commentId, message);
  } catch (error) {
    const errorMessage =
      error.response?.data?.error?.message ||
      error.message;

    await Delivery.findByIdAndUpdate(delivery._id, {
      "publicReply.status": "failed",
      "publicReply.error": errorMessage,
    });

    console.error("Public reply failed:", errorMessage);

    return;
  }

  await Delivery.findByIdAndUpdate(delivery._id, {
    "publicReply.status": "sent",
    "publicReply.replyId": response.id,
    "publicReply.sentAt": new Date(),
    "publicReply.error": null,
  });

  console.log("Public reply sent:", response.id);
};

module.exports = {
  processWebhook,
};