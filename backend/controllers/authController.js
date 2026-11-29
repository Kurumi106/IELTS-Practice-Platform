const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const authModel = require("../models/authModel");

const USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,50}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const signAccessToken = (user) => {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error("JWT_SECRET is not configured");
    }

    return jwt.sign(
        { id: user.id, role: user.role },
        secret,
        { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
    );
};

const toSafeUser = (user) => ({
    id: user.id,
    role_id: user.role_id,
    role: user.role,
    username: user.username,
    email: user.email,
    full_name: user.full_name,
    avatar_url: user.avatar_url,
    is_active: Boolean(user.is_active),
    created_at: user.created_at,
    updated_at: user.updated_at
});

const register = async (req, res) => {
    try {
        const rawUsername = typeof req.body.username === "string" ? req.body.username.trim() : "";
        const rawEmail = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const password = typeof req.body.password === "string" ? req.body.password : "";
        const fullName = typeof req.body.full_name === "string" ? req.body.full_name.trim() : null;

        if (!USERNAME_REGEX.test(rawUsername)) {
            return res.status(400).json({
                status: "error",
                message: "Username must be 3-50 characters and contain only letters, numbers, _ or -"
            });
        }

        if (!EMAIL_REGEX.test(rawEmail) || rawEmail.length > 255) {
            return res.status(400).json({
                status: "error",
                message: "Please provide a valid email address"
            });
        }

        if (password.length < 6 || password.length > 128) {
            return res.status(400).json({
                status: "error",
                message: "Password must be between 6 and 128 characters"
            });
        }

        if (fullName && fullName.length > 100) {
            return res.status(400).json({
                status: "error",
                message: "Full name must not exceed 100 characters"
            });
        }

        const existing = await authModel.findDuplicateUser(rawUsername, rawEmail);
        if (existing) {
            const conflictField = existing.email === rawEmail ? "Email" : "Username";
            return res.status(409).json({
                status: "error",
                message: `${conflictField} is already in use`
            });
        }

        const defaultRole = await authModel.findRoleByName("user");
        if (!defaultRole) {
            return res.status(500).json({
                status: "error",
                message: "Default user role is not configured"
            });
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const createdUser = await authModel.createUser({
            roleId: defaultRole.id,
            username: rawUsername,
            email: rawEmail,
            passwordHash,
            fullName
        });

        const safeUser = toSafeUser(createdUser);
        const token = signAccessToken(safeUser);

        res.status(201).json({
            status: "success",
            message: "User registered successfully",
            data: {
                token,
                user: safeUser
            }
        });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                status: "error",
                message: "Username or email is already in use"
            });
        }

        console.error("Register error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot register user"
        });
    }
};

const login = async (req, res) => {
    try {
        const rawIdentifier =
            req.body.identifier || req.body.email || req.body.username || "";
        const identifier = typeof rawIdentifier === "string" ? rawIdentifier.trim() : "";
        const password = typeof req.body.password === "string" ? req.body.password : "";

        if (!identifier || !password) {
            return res.status(400).json({
                status: "error",
                message: "Identifier (username or email) and password are required"
            });
        }

        const user = await authModel.findUserByIdentifier(identifier);
        if (!user) {
            return res.status(401).json({
                status: "error",
                message: "Invalid credentials"
            });
        }

        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({
                status: "error",
                message: "Invalid credentials"
            });
        }

        if (!user.is_active) {
            return res.status(403).json({
                status: "error",
                message: "Account is disabled"
            });
        }

        const safeUser = toSafeUser(user);
        const token = signAccessToken(safeUser);

        res.status(200).json({
            status: "success",
            data: {
                token,
                user: safeUser
            }
        });
    } catch (error) {
        console.error("Login error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot login"
        });
    }
};

const me = async (req, res) => {
    res.status(200).json({
        status: "success",
        data: req.user
    });
};

module.exports = {
    register,
    login,
    me
};
