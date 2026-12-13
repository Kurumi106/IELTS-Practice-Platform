const db = require("../config/database");

const SAFE_USER_COLUMNS = `
    id,
    role,
    username,
    email,
    full_name,
    avatar_url,
    is_active,
    created_at,
    updated_at
`;

const findUserById = async (id) => {
    const [rows] = await db.query(
        `SELECT ${SAFE_USER_COLUMNS}
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

const findUserByIdentifier = async (identifier) => {
    const [rows] = await db.query(
        `SELECT ${SAFE_USER_COLUMNS}, password_hash
         FROM users
         WHERE email = ? OR username = ?
         LIMIT 1`,
        [identifier.toLowerCase(), identifier]
    );
    return rows[0] || null;
};

const findDuplicateUser = async (username, email) => {
    const [rows] = await db.query(
        `SELECT id, username, email
         FROM users
         WHERE username = ? OR email = ?
         LIMIT 1`,
        [username, email]
    );
    return rows[0] || null;
};

const createUser = async ({ role = "student", username, email, passwordHash, fullName }) => {
    const [result] = await db.query(
        `INSERT INTO users (role, username, email, password_hash, full_name)
         VALUES (?, ?, ?, ?, ?)`,
        [role, username, email, passwordHash, fullName || null]
    );
    return findUserById(result.insertId);
};

module.exports = {
    findUserById,
    findUserByIdentifier,
    findDuplicateUser,
    createUser
};
