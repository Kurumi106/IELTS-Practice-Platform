const jwt = require("jsonwebtoken");
const authModel = require("../models/authModel");

const verifyToken = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                status: "error",
                message: "Access token is required"
            });
        }

        const token = authHeader.slice(7).trim();
        if (!token) {
            return res.status(401).json({
                status: "error",
                message: "Access token is required"
            });
        }

        const secret = process.env.JWT_SECRET;
        if (!secret) {
            console.error("JWT_SECRET is not configured");
            return res.status(500).json({
                status: "error",
                message: "Server authentication configuration error"
            });
        }

        let decoded;
        try {
            decoded = jwt.verify(token, secret);
        } catch (err) {
            return res.status(401).json({
                status: "error",
                message:
                    err.name === "TokenExpiredError"
                        ? "Token has expired"
                        : "Invalid access token"
            });
        }

        const user = await authModel.findUserById(decoded.id);
        if (!user) {
            return res.status(401).json({
                status: "error",
                message: "User not found"
            });
        }

        if (!user.is_active) {
            return res.status(403).json({
                status: "error",
                message: "Account is disabled"
            });
        }

        req.user = {
            ...user,
            is_active: Boolean(user.is_active)
        };
        next();
    } catch (error) {
        console.error("Verify token error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Authentication failed"
        });
    }
};

const requireRole = (...allowedRoles) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                status: "error",
                message: "Authentication required"
            });
        }

        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                status: "error",
                message: "Forbidden: insufficient permissions"
            });
        }

        next();
    };
};

module.exports = {
    verifyToken,
    requireRole
};
