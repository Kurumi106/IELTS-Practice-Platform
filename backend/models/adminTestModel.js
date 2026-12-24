const fs = require("fs");
const path = require("path");
const db = require("../config/database");
const { getSkillName, getQuestionTypeMeta } = require("../config/ieltsMeta");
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

const getTestEditorData = async (testId) => {
    const [tests] = await db.query(
        "SELECT id, title, description, test_type, duration_minutes, status FROM tests WHERE id = ? LIMIT 1",
        [testId]
    );
    if (tests.length === 0) return null;

    const [sections] = await db.query(
        "SELECT id, skill, section_order, title FROM test_sections WHERE test_id = ? ORDER BY section_order, id",
        [testId]
    );
    const [passages] = await db.query(
        `SELECT p.id, p.section_id, p.title, p.content_type, p.content_text, p.media_url
         FROM passages p
         JOIN test_sections ts ON p.section_id = ts.id
         WHERE ts.test_id = ?
         ORDER BY p.id`,
        [testId]
    );
    const [groups] = await db.query(
        `SELECT qg.id, qg.section_id, qg.passage_id, qg.title, qg.instructions, qg.group_order
         FROM question_groups qg
         JOIN test_sections ts ON qg.section_id = ts.id
         WHERE ts.test_id = ?
         ORDER BY qg.group_order, qg.id`,
        [testId]
    );
    const [questions] = await db.query(
        `SELECT q.id, q.group_id, q.question_type, q.response_mode, q.grading_mode, q.question_number, q.question_text, q.max_score
         FROM questions q
         JOIN question_groups qg ON q.group_id = qg.id
         JOIN test_sections ts ON qg.section_id = ts.id
         WHERE ts.test_id = ?
         ORDER BY q.question_number, q.id`,
        [testId]
    );
    const [options] = await db.query(
        `SELECT qo.id, qo.question_id, qo.option_key, qo.option_text, qo.sort_order
         FROM question_options qo
         JOIN questions q ON qo.question_id = q.id
         JOIN question_groups qg ON q.group_id = qg.id
         JOIN test_sections ts ON qg.section_id = ts.id
         WHERE ts.test_id = ?
         ORDER BY qo.sort_order, qo.id`,
        [testId]
    );
    const [answers] = await db.query(
        `SELECT qa.id, qa.question_id, qa.answer_text, qa.is_primary, qa.case_sensitive
         FROM question_answers qa
         JOIN questions q ON qa.question_id = q.id
         JOIN question_groups qg ON q.group_id = qg.id
         JOIN test_sections ts ON qg.section_id = ts.id
         WHERE ts.test_id = ?
         ORDER BY qa.is_primary DESC, qa.id`,
        [testId]
    );

    const optMap = new Map();
    for (const o of options) {
        if (!optMap.has(o.question_id)) optMap.set(o.question_id, []);
        optMap.get(o.question_id).push(o);
    }

    const ansMap = new Map();
    for (const a of answers) {
        if (!ansMap.has(a.question_id)) ansMap.set(a.question_id, []);
        ansMap.get(a.question_id).push(a);
    }

    const qMap = new Map();
    for (const q of questions) {
        if (!qMap.has(q.group_id)) qMap.set(q.group_id, []);
        qMap.get(q.group_id).push({
            ...q,
            options: optMap.get(q.id) || [],
            answers: ansMap.get(q.id) || []
        });
    }

    const gMap = new Map();
    for (const g of groups) {
        if (!gMap.has(g.section_id)) gMap.set(g.section_id, []);
        gMap.get(g.section_id).push({
            ...g,
            questions: qMap.get(g.id) || []
        });
    }

    const pMap = new Map();
    for (const p of passages) {
        if (!pMap.has(p.section_id)) pMap.set(p.section_id, []);
        pMap.get(p.section_id).push(p);
    }

    return {
        ...tests[0],
        sections: sections.map((sec) => ({
            ...sec,
            passages: pMap.get(sec.id) || [],
            question_groups: gMap.get(sec.id) || []
        }))
    };
};

async function replaceQuestionOptions(conn, questionId, options) {
    await conn.query("DELETE FROM question_options WHERE question_id = ?", [questionId]);
    for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        const key = String(opt.option_key || String.fromCharCode(65 + i)).trim();
        const text = String(opt.option_text || "").trim();
        if (!key || !text) continue;
        await conn.query(
            "INSERT INTO question_options (question_id, option_key, option_text, sort_order) VALUES (?, ?, ?, ?)",
            [questionId, key, text, i + 1]
        );
    }
}

async function replaceQuestionAnswers(conn, questionId, answers) {
    await conn.query("DELETE FROM question_answers WHERE question_id = ?", [questionId]);
    for (let i = 0; i < answers.length; i++) {
        const raw = typeof answers[i] === "string" ? answers[i] : answers[i]?.answer_text;
        const text = String(raw || "").trim();
        if (!text) continue;
        const isPrimary = i === 0 ? 1 : 0;
        await conn.query(
            "INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive) VALUES (?, ?, ?, 0)",
            [questionId, text, isPrimary]
        );
    }
}

const createQuestionInTest = async ({
    testId,
    sectionId,
    groupId,
    questionType,
    questionNumber,
    questionText,
    maxScore,
    options = [],
    answers = []
}) => {
    const typeMeta = getQuestionTypeMeta(questionType);
    if (!typeMeta) {
        throw new Error(`Unknown question_type "${questionType}"`);
    }

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [secRows] = await conn.query(
            "SELECT id, skill, title FROM test_sections WHERE id = ? AND test_id = ? LIMIT 1",
            [sectionId, testId]
        );
        if (secRows.length === 0) {
            await conn.rollback();
            return null;
        }

        let targetGroupId = groupId || null;
        if (targetGroupId) {
            const [grpRows] = await conn.query(
                "SELECT id FROM question_groups WHERE id = ? AND section_id = ? LIMIT 1",
                [targetGroupId, sectionId]
            );
            if (grpRows.length === 0) {
                throw new Error("Question group not found in this section");
            }
        } else {
            const [existingGroups] = await conn.query(
                "SELECT id FROM question_groups WHERE section_id = ? ORDER BY group_order, id LIMIT 1",
                [sectionId]
            );
            if (existingGroups.length > 0) {
                targetGroupId = existingGroups[0].id;
            } else {
                const [existingPassages] = await conn.query(
                    "SELECT id FROM passages WHERE section_id = ? ORDER BY id LIMIT 1",
                    [sectionId]
                );
                let passageId = existingPassages[0]?.id || null;
                if (!passageId) {
                    const [pRes] = await conn.query(
                        "INSERT INTO passages (section_id, title, content_type, content_text) VALUES (?, ?, 'text', NULL)",
                        [sectionId, `${secRows[0].title} - Passage`]
                    );
                    passageId = pRes.insertId;
                }
                const [gRes] = await conn.query(
                    "INSERT INTO question_groups (section_id, passage_id, title, group_order) VALUES (?, ?, 'Part 1', 1)",
                    [sectionId, passageId]
                );
                targetGroupId = gRes.insertId;
            }
        }

        const [qRes] = await conn.query(
            `INSERT INTO questions
             (group_id, question_type, response_mode, grading_mode, question_number, question_text, max_score)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                targetGroupId,
                questionType,
                typeMeta.response_mode,
                typeMeta.grading_mode,
                questionNumber,
                questionText,
                maxScore ?? 1.0
            ]
        );
        const questionId = qRes.insertId;

        if (Array.isArray(options) && options.length > 0) {
            await replaceQuestionOptions(conn, questionId, options);
        }
        if (Array.isArray(answers) && answers.length > 0) {
            await replaceQuestionAnswers(conn, questionId, answers);
        }

        await conn.commit();
        return { id: questionId, group_id: targetGroupId };
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

const updateQuestionById = async ({
    questionId,
    questionType,
    questionNumber,
    questionText,
    maxScore,
    options,
    answers
}) => {
    const typeMeta = getQuestionTypeMeta(questionType);
    if (!typeMeta) {
        throw new Error(`Unknown question_type "${questionType}"`);
    }

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [res] = await conn.query(
            `UPDATE questions
             SET question_type = ?, response_mode = ?, grading_mode = ?, question_number = ?, question_text = ?, max_score = ?
             WHERE id = ?`,
            [
                questionType,
                typeMeta.response_mode,
                typeMeta.grading_mode,
                questionNumber,
                questionText,
                maxScore ?? 1.0,
                questionId
            ]
        );
        if (res.affectedRows === 0) {
            await conn.rollback();
            return null;
        }

        if (Array.isArray(options)) {
            await replaceQuestionOptions(conn, questionId, options);
        }
        if (Array.isArray(answers)) {
            await replaceQuestionAnswers(conn, questionId, answers);
        }

        await conn.commit();
        return { id: questionId };
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

const deleteQuestionById = async (questionId) => {
    const [res] = await db.query("DELETE FROM questions WHERE id = ?", [questionId]);
    return res.affectedRows > 0;
};

module.exports = {
    getAllTestsForAdmin,
    createTestWithSections,
    importTestPayload,
    updateTest,
    deleteTestCascade,
    getTestEditorData,
    createQuestionInTest,
    updateQuestionById,
    deleteQuestionById
};
