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


const subscribeToWebhooks = async () => {
  const response = await instagramApi.post(
    `/${process.env.INSTAGRAM_ACCOUNT_ID}/subscribed_apps`,
    {
      subscribed_fields: "comments",
    }
  );

  return response.data;
};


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

const sendPublicReply = async (commentId, message) => {
  const response = await instagramApi.post(
    `/${commentId}/replies`,
    {
      message,
    }
  );

  return response.data;
};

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

const getWebhookSubscriptions = async () => {
  const accountId =
    process.env.INSTAGRAM_ACCOUNT_ID;

  const response = await instagramApi.get(
    `/${accountId}/subscribed_apps`
  );

  return response.data;
};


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
  getInstagramMedia,
  sendPublicReply,
  getInstagramProfile,
  getWebhookSubscriptions,
  verifyMediaOwnership,
};