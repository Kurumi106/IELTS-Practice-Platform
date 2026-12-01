const db = require("../config/database");

const getPublishedTests = async (filters = {}) => {
    const conditions = ["t.status = ?"];
    const params = ["published"];

    if (filters.test_type) {
        conditions.push("t.test_type = ?");
        params.push(filters.test_type);
    }

    if (filters.skill) {
        conditions.push(
            `EXISTS (
                SELECT 1
                FROM test_sections ts
                JOIN skills s ON ts.skill_id = s.id
                WHERE ts.test_id = t.id AND s.code = ?
            )`
        );
        params.push(filters.skill);
    }

    if (filters.search) {
        const keyword = `%${filters.search}%`;
        conditions.push("(t.title LIKE ? OR t.description LIKE ?)");
        params.push(keyword, keyword);
    }

    const [rows] = await db.query(
        `SELECT
            t.id,
            t.title,
            t.description,
            t.test_type,
            t.duration_minutes,
            t.status,
            t.created_at
        FROM tests t
        WHERE ${conditions.join(" AND ")}
        ORDER BY t.created_at DESC, t.id DESC`,
        params
    );

    return rows;
};

const getPublishedTestBase = async (id) => {
    const [tests] = await db.query(
        `SELECT
            id,
            title,
            description,
            test_type,
            duration_minutes,
            status,
            created_at
        FROM tests
        WHERE id = ?
        AND status = 'published'`,
        [id]
    );

    if (tests.length === 0) {
        return null;
    }

    const [sections] = await db.query(
        `SELECT
            ts.id,
            ts.skill_id,
            s.code AS skill_code,
            s.name AS skill_name,
            ts.section_order,
            ts.title,
            ts.instructions,
            ts.duration_seconds
        FROM test_sections ts
        JOIN skills s ON ts.skill_id = s.id
        WHERE ts.test_id = ?
        ORDER BY ts.section_order ASC`,
        [id]
    );

    return {
        ...tests[0],
        sections
    };
};

const getPublishedTestById = async (id) => {
    return getPublishedTestBase(id);
};

const groupBy = (rows, key) => {
    const map = new Map();
    for (const row of rows) {
        const k = row[key];
        if (k === null || k === undefined) continue;
        if (!map.has(k)) {
            map.set(k, []);
        }
        map.get(k).push(row);
    }
    return map;
};

const getPublishedTestContent = async (id) => {
    const test = await getPublishedTestBase(id);
    if (!test) {
        return null;
    }

    if (test.sections.length === 0) {
        return test;
    }

    const sectionIds = test.sections.map((s) => s.id);

    // Exclude passages.transcript and never query question_answers in active test content
    const [passages] = await db.query(
        `SELECT
            id,
            section_id,
            title,
            content_type,
            content_text,
            media_url,
            duration_seconds,
            created_at
        FROM passages
        WHERE section_id IN (?)
        ORDER BY id ASC`,
        [sectionIds]
    );

    const [groups] = await db.query(
        `SELECT
            id,
            section_id,
            passage_id,
            title,
            instructions,
            group_order
        FROM question_groups
        WHERE section_id IN (?)
        ORDER BY group_order ASC, id ASC`,
        [sectionIds]
    );

    const groupIds = groups.map((g) => g.id);
    let questions = [];
    let options = [];

    if (groupIds.length > 0) {
        const [questionRows] = await db.query(
            `SELECT
                q.id,
                q.group_id,
                q.question_type_id,
                qt.code AS question_type_code,
                qt.name AS question_type_name,
                qt.response_mode,
                qt.grading_mode,
                q.question_number,
                q.prompt,
                q.max_score,
                q.extra_data
            FROM questions q
            JOIN question_types qt ON q.question_type_id = qt.id
            WHERE q.group_id IN (?)
            ORDER BY q.question_number ASC, q.id ASC`,
            [groupIds]
        );
        questions = questionRows;

        const questionIds = questions.map((q) => q.id);
        if (questionIds.length > 0) {
            const [optionRows] = await db.query(
                `SELECT
                    id,
                    group_id,
                    question_id,
                    option_key,
                    option_text,
                    media_url,
                    sort_order
                FROM question_options
                WHERE question_id IN (?) OR group_id IN (?)
                ORDER BY sort_order ASC, id ASC`,
                [questionIds, groupIds]
            );
            options = optionRows;
        } else {
            const [optionRows] = await db.query(
                `SELECT
                    id,
                    group_id,
                    question_id,
                    option_key,
                    option_text,
                    media_url,
                    sort_order
                FROM question_options
                WHERE group_id IN (?)
                ORDER BY sort_order ASC, id ASC`,
                [groupIds]
            );
            options = optionRows;
        }
    }

    const passagesBySection = groupBy(passages, "section_id");
    const groupsBySection = groupBy(groups, "section_id");
    const questionsByGroup = groupBy(questions, "group_id");
    const optionsByQuestion = groupBy(options, "question_id");
    const optionsByGroup = groupBy(options, "group_id");

    const enrichedSections = test.sections.map((section) => {
        const sectionGroups = (groupsBySection.get(section.id) || []).map((group) => {
            const groupQuestions = (questionsByGroup.get(group.id) || []).map((q) => ({
                ...q,
                options: optionsByQuestion.get(q.id) || []
            }));

            return {
                ...group,
                shared_options: optionsByGroup.get(group.id) || [],
                questions: groupQuestions
            };
        });

        return {
            ...section,
            passages: passagesBySection.get(section.id) || [],
            question_groups: sectionGroups
        };
    });

    return {
        ...test,
        sections: enrichedSections
    };
};

module.exports = {
    getPublishedTests,
    getPublishedTestById,
    getPublishedTestContent
};
