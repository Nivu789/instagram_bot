
const axios = require("axios");

const BASE_URL = `${process.env.GRAPH_API_URL}/${process.env.GRAPH_API_VERSION}`;

const instagramApi = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  maxRedirects: 0,

  headers: {
    Authorization: `Bearer ${process.env.INSTAGRAM_ACCESS_TOKEN}`,
  },
});

// Validate Instagram resource IDs
const isValidInstagramId = (value) =>
  typeof value === "string" &&
  /^\d{1,50}$/.test(value);

// Validate recipient or comment ID
const validateInstagramId = (value) => {
  if (!isValidInstagramId(value)) {
    throw new Error("Invalid Instagram ID");
  }
};

// Build an interactive button message
const buildButtonMessage = (text, buttons) => {
  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 640
  ) {
    throw new Error("Invalid button message text");
  }

  if (
    !Array.isArray(buttons) ||
    buttons.length < 1 ||
    buttons.length > 3
  ) {
    throw new Error("Provide between 1 and 3 buttons");
  }

  const validatedButtons = buttons.map((button) => {
    if (
      !button ||
      typeof button.title !== "string" ||
      !button.title.trim() ||
      button.title.length > 20
    ) {
      throw new Error("Invalid button title");
    }

    if (button.type === "postback") {
      if (
        typeof button.payload !== "string" ||
        !button.payload.trim() ||
        button.payload.length > 1000
      ) {
        throw new Error("Invalid postback payload");
      }

      return {
        type: "postback",
        title: button.title,
        payload: button.payload,
      };
    }

    if (button.type === "web_url") {
      let url;

      try {
        url = new URL(button.url);
      } catch {
        throw new Error("Invalid button URL");
      }

      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password
      ) {
        throw new Error("Button URL must use HTTPS");
      }

      return {
        type: "web_url",
        title: button.title,
        url: url.toString(),
      };
    }

    throw new Error("Unsupported button type");
  });

  return {
    attachment: {
      type: "template",
      payload: {
        template_type: "button",
        text,
        buttons: validatedButtons,
      },
    },
  };
};

// Get assigned Instagram accounts
const getInstagramAccounts = async () => {
  const response = await instagramApi.get(
    "/me/assigned_instagram_accounts",
    {
      params: {
        fields: "id,username",
      },
    }
  );

  return response.data;
};

// Subscribe to all required webhook fields
const subscribeToWebhooks = async () => {
  const response = await instagramApi.post(
    `/${process.env.INSTAGRAM_ACCOUNT_ID}/subscribed_apps`,
    {
      subscribed_fields:
        "comments,messages,messaging_postbacks",
    }
  );

  return response.data;
};

// Send an ordinary private reply to a comment
const sendPrivateReply = async (commentId, message) => {
  const response = await instagramApi.post(
    `/${process.env.INSTAGRAM_ACCOUNT_ID}/messages`,
    {
      recipient: {
        comment_id: commentId,
      },
      message: {
        text: message,
      },
    }
  );

  return response.data;
};

// Send an interactive private reply to a comment
const sendPrivateReplyWithButton = async (
  commentId,
  text,
  buttons
) => {
  validateInstagramId(commentId);

  const message = buildButtonMessage(text, buttons);

  const response = await instagramApi.post(
    `/${process.env.INSTAGRAM_ACCOUNT_ID}/messages`,
    {
      recipient: {
        comment_id: commentId,
      },
      message,
    }
  );

  return response.data;
};

// Send a direct message after user interaction
const sendDirectMessage = async (
  recipientId,
  message
) => {
  validateInstagramId(recipientId);

  if (
    typeof message !== "string" ||
    !message.trim() ||
    Buffer.byteLength(message, "utf8") > 1000
  ) {
    throw new Error("Invalid direct message");
  }

  const response = await instagramApi.post(
    `/${process.env.INSTAGRAM_ACCOUNT_ID}/messages`,
    {
      recipient: {
        id: recipientId,
      },
      message: {
        text: message,
      },
    }
  );

  return response.data;
};

// Send an interactive direct message
const sendDirectMessageWithButton = async (
  recipientId,
  text,
  buttons
) => {
  validateInstagramId(recipientId);

  const message = buildButtonMessage(text, buttons);

  const response = await instagramApi.post(
    `/${process.env.INSTAGRAM_ACCOUNT_ID}/messages`,
    {
      recipient: {
        id: recipientId,
      },
      message,
    }
  );

  return response.data;
};

// Retrieve Instagram user profile and follower status
const getInstagramUserProfile = async (
  recipientId
) => {
  validateInstagramId(recipientId);

  const response = await instagramApi.get(
    `/${recipientId}`,
    {
      params: {
        fields: [
          "id",
          "username",
          "is_user_follow_business",
        ].join(","),
      },
    }
  );

  return response.data;
};

// Get Instagram media
const getInstagramMedia = async ({
  limit = 20,
  after,
} = {}) => {
  const response = await instagramApi.get(
    `/${process.env.INSTAGRAM_ACCOUNT_ID}/media`,
    {
      params: {
        fields: [
          "id",
          "caption",
          "media_type",
          "media_product_type",
          "media_url",
          "thumbnail_url",
          "permalink",
          "timestamp",
          "comments_count",
          "like_count",
        ].join(","),

        limit,

        ...(after && { after }),
      },
    }
  );

  return response.data;
};

// Send a public comment reply
const sendPublicReply = async (
  commentId,
  message
) => {
  const response = await instagramApi.post(
    `/${commentId}/replies`,
    {
      message,
    }
  );

  return response.data;
};

// Get connected Instagram account profile
const getInstagramProfile = async () => {
  const accountId =
    process.env.INSTAGRAM_ACCOUNT_ID;

  const response = await instagramApi.get(
    `/${accountId}`,
    {
      params: {
        fields: [
          "id",
          "username",
          "name",
          "profile_picture_url",
          "followers_count",
          "follows_count",
          "media_count",
        ].join(","),
      },
    }
  );

  return response.data;
};

// Get current webhook subscriptions
const getWebhookSubscriptions = async () => {
  const accountId =
    process.env.INSTAGRAM_ACCOUNT_ID;

  const response = await instagramApi.get(
    `/${accountId}/subscribed_apps`
  );

  return response.data;
};

// Verify media ownership
const verifyMediaOwnership = async (mediaId) => {
  if (
    typeof mediaId !== "string" ||
    !/^\d+$/.test(mediaId)
  ) {
    return false;
  }

  const accountId =
    process.env.INSTAGRAM_ACCOUNT_ID;

  let after;

  const visitedCursors = new Set();

  do {
    const response = await instagramApi.get(
      `/${accountId}/media`,
      {
        params: {
          fields: "id",
          limit: 100,
          ...(after && { after }),
        },
      }
    );

    const { data, paging } = response.data;

    if (!Array.isArray(data)) {
      throw new Error(
        "Invalid Instagram media response"
      );
    }

    const mediaExists = data.some(
      (media) => String(media.id) === mediaId
    );

    if (mediaExists) {
      return true;
    }

    if (!paging?.next) {
      return false;
    }

    after = paging?.cursors?.after;

    if (!after || visitedCursors.has(after)) {
      throw new Error(
        "Invalid Instagram media pagination"
      );
    }

    visitedCursors.add(after);
  } while (after);

  return false;
};

module.exports = {
  getInstagramAccounts,
  subscribeToWebhooks,
  sendPrivateReply,
  sendPrivateReplyWithButton,
  sendDirectMessage,
  sendDirectMessageWithButton,
  getInstagramUserProfile,
  getInstagramMedia,
  sendPublicReply,
  getInstagramProfile,
  getWebhookSubscriptions,
  verifyMediaOwnership,
};
