const MAX_DM_LENGTH = 1000;
const MAX_PUBLIC_REPLY_LENGTH = 1000;

const renderTemplate = (
  template,
  variables = {}
) => {
  if (typeof template !== "string") {
    return "";
  }

  return template.replace(
    /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g,
    (match, key) => {
      if (
        !Object.prototype.hasOwnProperty.call(
          variables,
          key
        )
      ) {
        return match;
      }

      return String(variables[key] ?? "");
    }
  ).trim();
};

const validateRenderedMessage = (
  message,
  maxLength
) => {
  if (
    typeof message !== "string" ||
    !message.trim()
  ) {
    return {
      valid: false,
      error: "Generated message is empty",
    };
  }

  if (/\{\{.*?\}\}/s.test(message)) {
    return {
      valid: false,
      error:
        "Message contains unresolved template variables",
    };
  }

  if (message.length > maxLength) {
    return {
      valid: false,
      error:
        `Generated message exceeds ${maxLength} characters`,
    };
  }

  return {
    valid: true,
    error: null,
  };
};

module.exports = {
  renderTemplate,
  validateRenderedMessage,
  MAX_DM_LENGTH,
  MAX_PUBLIC_REPLY_LENGTH,
};