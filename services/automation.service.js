const { sendPrivateReply } = require("./instagram.service");

const processedComments = new Set();

const processWebhook = async (body) => {
  if (body.object !== "instagram") return;

  for (const entry of body.entry || []) {
    if (entry.id !== process.env.INSTAGRAM_ACCOUNT_ID) continue;

    for (const change of entry.changes || []) {
      if (change.field !== "comments") continue;

      const comment = change.value;

      const commentId = comment.id;
      const mediaId = comment.media?.id;
      const text = comment.text?.trim().toLowerCase();

      const keyword = process.env.TRIGGER_KEYWORD
        .trim()
        .toLowerCase();

      if (!commentId) continue;

      if (mediaId !== process.env.TARGET_MEDIA_ID) continue;

      if (text !== keyword) continue;

      if (processedComments.has(commentId)) continue;

      processedComments.add(commentId);

      const message = `Hey! Thanks for commenting ❤️

Here's the product link you requested:

${process.env.PRODUCT_LINK}

Happy shopping!`;

      try {
        const response = await sendPrivateReply(
          commentId,
          message
        );

        console.log("DM sent successfully:", response);
      } catch (error) {
        processedComments.delete(commentId);

        console.error(
          "Failed to send DM:",
          error.response?.data?.error?.message || error.message
        );
      }
    }
  }
};

module.exports = {
  processWebhook,
};