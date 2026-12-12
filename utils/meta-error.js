const axios = require("axios");

const getSafeMetaError = (error) => {
  if (!axios.isAxiosError(error)) {
    return "Unexpected Instagram operation failure";
  }

  const status = error.response?.status;
  const metaError = error.response?.data?.error;

  const code = Number.isInteger(metaError?.code)
    ? metaError.code
    : null;

  const subcode = Number.isInteger(
    metaError?.error_subcode
  )
    ? metaError.error_subcode
    : null;

  let message;

  if (
    error.code === "ECONNABORTED" ||
    error.code === "ETIMEDOUT"
  ) {
    message =
      "Instagram API request timed out. Delivery outcome is unconfirmed.";
  } else if (code === 190 || status === 401) {
    message =
      "Instagram access token is invalid or expired";
  } else if (
    code === 10 ||
    code === 200 ||
    status === 403
  ) {
    message =
      "Instagram API permission denied";
  } else if (
    status === 429 ||
    [4, 17, 32, 613].includes(code)
  ) {
    message =
      "Instagram API rate limit reached";
  } else if (status >= 500) {
    message =
      "Instagram API temporarily unavailable. Delivery outcome is unconfirmed.";
  } else if (!error.response) {
    message =
      "Instagram API connection failed. Delivery outcome is unconfirmed.";
  } else if (status === 400) {
    message =
      "Instagram rejected the request";
  } else {
    message =
      "Unable to complete Instagram operation";
  }

  const details = [];

  if (code !== null) {
    details.push(`code: ${code}`);
  }

  if (subcode !== null) {
    details.push(`subcode: ${subcode}`);
  }

  return details.length
    ? `${message} (${details.join(", ")})`
    : message;
};

module.exports = {
  getSafeMetaError,
};