const db = require("../config/database");

const SAFE_USER_COLUMNS = `
    u.id,
    u.role_id,
    r.name AS role,
    u.username,
    u.email,
    u.full_name,
    u.avatar_url,
    u.is_active,
    u.created_at,
    u.updated_at
`;

const findRoleByName = async (name) => {
    const [rows] = await db.query(
        "SELECT id, name, description FROM roles WHERE name = ? LIMIT 1",
        [name]
    );
    return rows[0] || null;
};

const findUserById = async (id) => {
    const [rows] = await db.query(
        `SELECT ${SAFE_USER_COLUMNS}
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = ?
         LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

const findUserByIdentifier = async (identifier) => {
    const [rows] = await db.query(
        `SELECT ${SAFE_USER_COLUMNS}, u.password_hash
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.email = ? OR u.username = ?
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

const createUser = async ({ roleId, username, email, passwordHash, fullName }) => {
    const [result] = await db.query(
        `INSERT INTO users (role_id, username, email, password_hash, full_name)
         VALUES (?, ?, ?, ?, ?)`,
        [roleId, username, email, passwordHash, fullName || null]
    );
    return findUserById(result.insertId);
};

module.exports = {
    findRoleByName,
    findUserById,
    findUserByIdentifier,
    findDuplicateUser,
    createUser
};
