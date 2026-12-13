const fs = require("fs");
const path = require("path");
const db = require("../config/database");
const { getSkillName } = require("../config/ieltsMeta");
const { importSingleTest } = require("../database/scripts/importTest");

const UPLOADS_ROOT = path.resolve(__dirname, "../uploads");

const getAllTestsForAdmin = async () => {
    const [rows] = await db.query(
        `SELECT
            t.id,
            t.title,
            t.description,
            t.test_type,
            t.duration_minutes,
            t.status,
            t.created_by,
            u.username AS created_by_username,
            t.created_at,
            t.updated_at,
            (SELECT COUNT(*) FROM test_sections ts WHERE ts.test_id = t.id) AS section_count,
            (SELECT GROUP_CONCAT(DISTINCT ts.skill ORDER BY ts.section_order SEPARATOR ',')
             FROM test_sections ts WHERE ts.test_id = t.id) AS skills,
            (SELECT COUNT(*)
             FROM questions q
             JOIN question_groups qg ON q.group_id = qg.id
             JOIN test_sections ts ON qg.section_id = ts.id
             WHERE ts.test_id = t.id) AS question_count,
            (SELECT COUNT(*) FROM test_attempts ta WHERE ta.test_id = t.id) AS attempt_count
         FROM tests t
         LEFT JOIN users u ON t.created_by = u.id
         ORDER BY t.created_at DESC, t.id DESC`
    );
    return rows;
};

const createTestWithSections = async ({
    title,
    description,
    testType,
    durationMinutes,
    status,
    createdBy,
    skills
}) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [result] = await conn.query(
            `INSERT INTO tests (title, description, test_type, duration_minutes, status, created_by)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                title,
                description || null,
                testType,
                durationMinutes ?? null,
                status,
                createdBy
            ]
        );
        const testId = result.insertId;

        const defaultDurations = {
            listening: 1800,
            reading: 3600,
            writing: 3600,
            speaking: 900
        };

        for (let i = 0; i < skills.length; i++) {
            const skill = skills[i];
            await conn.query(
                `INSERT INTO test_sections (test_id, skill, section_order, title, duration_seconds)
                 VALUES (?, ?, ?, ?, ?)`,
                [
                    testId,
                    skill,
                    i + 1,
                    `${getSkillName(skill)} Test`,
                    defaultDurations[skill] || null
                ]
            );
        }

        await conn.commit();
        const [rows] = await db.query(
            `SELECT id, title, description, test_type, duration_minutes, status, created_by, created_at
             FROM tests WHERE id = ? LIMIT 1`,
            [testId]
        );
        return rows[0];
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

const importTestPayload = async (payload, createdBy) => {
    const tests = Array.isArray(payload) ? payload : [payload];
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const imported = [];

        for (const testData of tests) {
            const id = await importSingleTest(conn, testData);
            if (createdBy) {
                await conn.query(
                    `UPDATE tests SET created_by = COALESCE(created_by, ?) WHERE id = ?`,
                    [createdBy, id]
                );
            }
            imported.push({ id, title: testData.title });
        }

        await conn.commit();
        return imported;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

const updateTest = async (id, fields) => {
    const updates = [];
    const params = [];

    if (fields.title !== undefined) {
        updates.push("title = ?");
        params.push(fields.title);
    }
    if (fields.description !== undefined) {
        updates.push("description = ?");
        params.push(fields.description);
    }
    if (fields.test_type !== undefined) {
        updates.push("test_type = ?");
        params.push(fields.test_type);
    }
    if (fields.duration_minutes !== undefined) {
        updates.push("duration_minutes = ?");
        params.push(fields.duration_minutes);
    }
    if (fields.status !== undefined) {
        updates.push("status = ?");
        params.push(fields.status);
    }

    if (updates.length === 0) {
        return null;
    }

    params.push(id);
    const [result] = await db.query(
        `UPDATE tests SET ${updates.join(", ")} WHERE id = ?`,
        params
    );

    if (result.affectedRows === 0) {
        return null;
    }

    const [rows] = await db.query(
        `SELECT id, title, description, test_type, duration_minutes, status, updated_at
         FROM tests WHERE id = ? LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

const deleteTestCascade = async (id) => {
    const conn = await db.getConnection();
    const audioFilesToDelete = [];

    try {
        await conn.beginTransaction();

        const [existing] = await conn.query(
            "SELECT id, title FROM tests WHERE id = ? LIMIT 1",
            [id]
        );
        if (existing.length === 0) {
            await conn.rollback();
            return null;
        }

        const [speakingSubs] = await conn.query(
            `SELECT s.audio_url
             FROM submissions s
             JOIN test_attempts ta ON s.attempt_id = ta.id
             WHERE ta.test_id = ? AND s.audio_url IS NOT NULL`,
            [id]
        );
        for (const row of speakingSubs) {
            if (row.audio_url && row.audio_url.startsWith("/uploads/speaking/")) {
                const rel = row.audio_url.replace(/^\/uploads\//, "");
                audioFilesToDelete.push(path.join(UPLOADS_ROOT, rel));
            }
        }

        const [attResult] = await conn.query(
            "DELETE FROM test_attempts WHERE test_id = ?",
            [id]
        );

        await conn.query("DELETE FROM tests WHERE id = ?", [id]);

        await conn.commit();

        for (const filePath of audioFilesToDelete) {
            fs.unlink(filePath, () => {});
        }

        return {
            id: existing[0].id,
            title: existing[0].title,
            deleted_attempts: attResult.affectedRows
        };
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

module.exports = {
    getAllTestsForAdmin,
    createTestWithSections,
    importTestPayload,
    updateTest,
    deleteTestCascade
};
