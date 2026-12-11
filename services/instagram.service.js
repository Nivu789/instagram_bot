const axios = require("axios");

const BASE_URL = `${process.env.GRAPH_API_URL}/${process.env.GRAPH_API_VERSION}`;

const instagramApi = axios.create({
  baseURL: BASE_URL,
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

module.exports = {
  getInstagramAccounts,
  subscribeToWebhooks,
  sendPrivateReply,
  getInstagramMedia,
  sendPublicReply,
  getInstagramProfile,
  getWebhookSubscriptions,
};