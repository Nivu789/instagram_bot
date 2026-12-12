const { ZodError } = require("zod");
const axios = require("axios");

const errorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    // Invalid JSON body
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON request body",
        });
    }

    // Oversized request
    if (err.type === "entity.too.large") {
        return res.status(413).json({
            success: false,
            message: "Request payload is too large",
        });
    }

    // Unsupported content encoding or charset
    if (
        err.type === "encoding.unsupported" ||
        err.type === "charset.unsupported"
    ) {
        return res.status(415).json({
            success: false,
            message: "Unsupported request encoding",
        });
    }

    // Zod validation
    if (err instanceof ZodError) {
        return res.status(400).json({
            success: false,
            message: "Validation failed",
            errors: err.issues.map((issue) => ({
                field: issue.path.join("."),
                message: issue.message,
            })),
        });
    }

    // Mongoose validation
    if (err.name === "ValidationError") {
        return res.status(400).json({
            success: false,
            message: "Validation failed",
            errors: Object.keys(err.errors).map(
                (field) => ({
                    field,
                    message: "Invalid field value",
                })
            ),
        });
    }

    // Invalid MongoDB ID
    if (err.name === "CastError") {
        return res.status(400).json({
            success: false,
            message: "Invalid resource ID",
        });
    }

    // Duplicate automation
    if (err.code === 11000) {
        return res.status(409).json({
            success: false,
            message: "An automation already exists for this post",
        });
    }

    if (err.name === "VersionError") {
        return res.status(409).json({
            success: false,
            message:
                "Automation was modified by another request. Please refresh and try again.",
        });
    }

    if (axios.isAxiosError(err)) {
        console.error("Upstream API request failed", {
            code: err.code,
            status: err.response?.status,
        });

        const isTimeout =
            err.code === "ECONNABORTED" ||
            err.code === "ETIMEDOUT";

        return res.status(isTimeout ? 504 : 502).json({
            success: false,
            message: isTimeout
                ? "Instagram API request timed out"
                : "Unable to complete Instagram API request",
        });
    }

    // Avoid logging credentials, request bodies or Axios configs
    console.error("Unhandled backend error", {
        name: err.name,
        method: req.method,
        status: err.response?.status,
    });

    return res.status(500).json({
        success: false,
        message: "Internal server error",
    });
};

module.exports = errorHandler;