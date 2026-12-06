const db = require("../config/database");

const normalizeText = (value, caseSensitive = false) => {
    if (value === null || value === undefined) return "";
    const trimmed = String(value).trim().replace(/\s+/g, " ");
    return caseSensitive ? trimmed : trimmed.toLowerCase();
};

/**
 * Convert raw score to IELTS 0.0 - 9.0 band score (scaled to a 40-point IELTS scale).
 */
const calculateIeltsBand = (rawScore, maxScore) => {
    if (!maxScore || maxScore <= 0) return 0.0;
    const scaled = (Number(rawScore) / Number(maxScore)) * 40;

    if (scaled >= 39) return 9.0;
    if (scaled >= 37) return 8.5;
    if (scaled >= 35) return 8.0;
    if (scaled >= 32) return 7.5;
    if (scaled >= 30) return 7.0;
    if (scaled >= 26) return 6.5;
    if (scaled >= 23) return 6.0;
    if (scaled >= 18) return 5.5;
    if (scaled >= 16) return 5.0;
    if (scaled >= 13) return 4.5;
    if (scaled >= 10) return 4.0;
    if (scaled >= 8) return 3.5;
    if (scaled >= 6) return 3.0;
    if (scaled >= 4) return 2.5;
    if (scaled >= 2) return 2.0;
    if (scaled >= 1) return 1.0;
    return 0.0;
};

const getPublishedTestForAttempt = async (testId) => {
    const [rows] = await db.query(
        `SELECT id, title, test_type, duration_minutes, status
         FROM tests
         WHERE id = ? AND status = 'published'
         LIMIT 1`,
        [testId]
    );
    return rows[0] || null;
};

const createAttempt = async ({ userId, testId, durationMinutes }) => {
    const [result] = await db.query(
        `INSERT INTO test_attempts (user_id, test_id, status, started_at, expires_at)
         VALUES (
            ?, ?, 'in_progress', NOW(),
            CASE WHEN ? IS NOT NULL THEN DATE_ADD(NOW(), INTERVAL ? MINUTE) ELSE NULL END
         )`,
        [userId, testId, durationMinutes ?? null, durationMinutes ?? null]
    );

    return findAttemptById(result.insertId);
};

const findAttemptById = async (attemptId) => {
    const [rows] = await db.query(
        `SELECT
            ta.id,
            ta.user_id,
            ta.test_id,
            t.title AS test_title,
            t.test_type,
            t.duration_minutes,
            ta.status,
            ta.started_at,
            ta.submitted_at,
            ta.expires_at,
            ta.created_at
         FROM test_attempts ta
         JOIN tests t ON ta.test_id = t.id
         WHERE ta.id = ?
         LIMIT 1`,
        [attemptId]
    );
    return rows[0] || null;
};

const saveDraftAnswers = async (attemptId, testId, answers) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const questionIds = [...new Set(answers.map((a) => a.question_id))];
        const [validQuestions] = await conn.query(
            `SELECT q.id, q.group_id
             FROM questions q
             JOIN question_groups qg ON q.group_id = qg.id
             JOIN test_sections ts ON qg.section_id = ts.id
             WHERE ts.test_id = ? AND q.id IN (?)`,
            [testId, questionIds]
        );

        const validQuestionMap = new Map(validQuestions.map((q) => [q.id, q.group_id]));
        for (const qId of questionIds) {
            if (!validQuestionMap.has(qId)) {
                const err = new Error(`Question ${qId} does not belong to this test`);
                err.statusCode = 400;
                throw err;
            }
        }

        const optionIds = answers
            .map((a) => a.selected_option_id)
            .filter((id) => id !== null && id !== undefined);

        if (optionIds.length > 0) {
            const [optRows] = await conn.query(
                `SELECT id, question_id, group_id
                 FROM question_options
                 WHERE id IN (?)`,
                [optionIds]
            );
            const optMap = new Map(optRows.map((o) => [o.id, o]));

            for (const ans of answers) {
                if (ans.selected_option_id === null || ans.selected_option_id === undefined) {
                    continue;
                }
                const opt = optMap.get(ans.selected_option_id);
                const qGroupId = validQuestionMap.get(ans.question_id);
                if (!opt || (opt.question_id !== ans.question_id && opt.group_id !== qGroupId)) {
                    const err = new Error(
                        `Option ${ans.selected_option_id} is not valid for question ${ans.question_id}`
                    );
                    err.statusCode = 400;
                    throw err;
                }
            }
        }

        for (const ans of answers) {
            const responseData =
                ans.response_data !== undefined && ans.response_data !== null
                    ? JSON.stringify(ans.response_data)
                    : null;

            await conn.query(
                `INSERT INTO user_answers
                 (attempt_id, question_id, selected_option_id, answer_text, response_data, answered_at)
                 VALUES (?, ?, ?, ?, ?, NOW())
                 ON DUPLICATE KEY UPDATE
                    selected_option_id = VALUES(selected_option_id),
                    answer_text = VALUES(answer_text),
                    response_data = VALUES(response_data),
                    answered_at = NOW()`,
                [
                    attemptId,
                    ans.question_id,
                    ans.selected_option_id ?? null,
                    ans.answer_text ?? null,
                    responseData
                ]
            );
        }

        await conn.commit();

        const [savedRows] = await db.query(
            `SELECT id, question_id, selected_option_id, answer_text, response_data, answered_at
             FROM user_answers
             WHERE attempt_id = ?
             ORDER BY question_id ASC`,
            [attemptId]
        );
        return savedRows;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

const evaluateUserAnswer = (question, userAnswer, optionById, correctAnswers) => {
    if (!userAnswer || correctAnswers.length === 0) {
        return false;
    }

    let candidate = userAnswer.answer_text;
    if (question.response_mode === "choice" && userAnswer.selected_option_id) {
        const selectedOpt = optionById.get(userAnswer.selected_option_id);
        if (selectedOpt) {
            candidate = selectedOpt.option_key;
        }
    }

    if (candidate === null || candidate === undefined || String(candidate).trim() === "") {
        return false;
    }

    return correctAnswers.some((ans) => {
        const caseSensitive = Boolean(ans.case_sensitive);
        return normalizeText(candidate, caseSensitive) === normalizeText(ans.answer_text, caseSensitive);
    });
};

const submitAndGradeAttempt = async (attempt) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const isExpired =
            attempt.expires_at && new Date(attempt.expires_at).getTime() < Date.now();
        const finalStatus = isExpired ? "timed_out" : "submitted";

        await conn.query(
            `UPDATE test_attempts
             SET status = ?, submitted_at = NOW()
             WHERE id = ? AND status = 'in_progress'`,
            [finalStatus, attempt.id]
        );

        await conn.query(
            `UPDATE writing_submissions
             SET status = 'submitted', submitted_at = COALESCE(submitted_at, NOW())
             WHERE attempt_id = ? AND status = 'draft'`,
            [attempt.id]
        );

        await conn.query(
            `UPDATE speaking_submissions
             SET status = 'submitted', submitted_at = COALESCE(submitted_at, NOW())
             WHERE attempt_id = ? AND status = 'draft'`,
            [attempt.id]
        );

        const [sections] = await conn.query(
            `SELECT ts.id, ts.skill_id, s.code AS skill_code
             FROM test_sections ts
             JOIN skills s ON ts.skill_id = s.id
             WHERE ts.test_id = ?`,
            [attempt.test_id]
        );

        const [questions] = await conn.query(
            `SELECT
                q.id,
                q.group_id,
                q.max_score,
                ts.skill_id,
                s.code AS skill_code,
                qt.response_mode,
                qt.grading_mode
             FROM questions q
             JOIN question_groups qg ON q.group_id = qg.id
             JOIN test_sections ts ON qg.section_id = ts.id
             JOIN skills s ON ts.skill_id = s.id
             JOIN question_types qt ON q.question_type_id = qt.id
             WHERE ts.test_id = ?`,
            [attempt.test_id]
        );

        const [userAnswerRows] = await conn.query(
            `SELECT id, question_id, selected_option_id, answer_text
             FROM user_answers
             WHERE attempt_id = ?`,
            [attempt.id]
        );
        const userAnswerByQuestion = new Map(
            userAnswerRows.map((row) => [row.question_id, row])
        );

        const questionIds = questions.map((q) => q.id);
        let optionById = new Map();
        const answersByQuestion = new Map();

        if (questionIds.length > 0) {
            const [optionRows] = await conn.query(
                `SELECT id, option_key
                 FROM question_options
                 WHERE question_id IN (?)`,
                [questionIds]
            );
            optionById = new Map(optionRows.map((o) => [o.id, o]));

            const [correctRows] = await conn.query(
                `SELECT question_id, answer_text, case_sensitive
                 FROM question_answers
                 WHERE question_id IN (?)`,
                [questionIds]
            );
            for (const row of correctRows) {
                if (!answersByQuestion.has(row.question_id)) {
                    answersByQuestion.set(row.question_id, []);
                }
                answersByQuestion.get(row.question_id).push(row);
            }
        }

        const skillStats = new Map();
        for (const sec of sections) {
            if (!skillStats.has(sec.skill_id)) {
                skillStats.set(sec.skill_id, {
                    skill_id: sec.skill_id,
                    skill_code: sec.skill_code,
                    raw_score: 0,
                    max_score: 0,
                    has_automatic: false,
                    has_non_automatic: false
                });
            }
        }

        for (const q of questions) {
            const stat = skillStats.get(q.skill_id);
            if (!stat) continue;

            const qMax = Number(q.max_score || 0);
            stat.max_score += qMax;

            if (q.grading_mode === "automatic") {
                stat.has_automatic = true;
                const ua = userAnswerByQuestion.get(q.id);
                const correctList = answersByQuestion.get(q.id) || [];
                const isCorrect = evaluateUserAnswer(q, ua, optionById, correctList);
                const scoreAwarded = isCorrect ? qMax : 0;

                if (isCorrect) {
                    stat.raw_score += scoreAwarded;
                }

                if (ua) {
                    await conn.query(
                        `UPDATE user_answers
                         SET is_correct = ?, score_awarded = ?
                         WHERE id = ?`,
                        [isCorrect ? 1 : 0, scoreAwarded, ua.id]
                    );
                }
            } else {
                stat.has_non_automatic = true;
            }
        }

        for (const stat of skillStats.values()) {
            const isAutoOnly = stat.has_automatic && !stat.has_non_automatic;
            const bandScore = isAutoOnly
                ? calculateIeltsBand(stat.raw_score, stat.max_score)
                : null;

            await conn.query(
                `INSERT INTO attempt_scores
                 (attempt_id, skill_id, raw_score, max_score, band_score, grading_status, graded_at)
                 VALUES (?, ?, ?, ?, ?, ?, CASE WHEN ? = 'completed' THEN NOW() ELSE NULL END)
                 ON DUPLICATE KEY UPDATE
                    raw_score = VALUES(raw_score),
                    max_score = VALUES(max_score),
                    band_score = VALUES(band_score),
                    grading_status = VALUES(grading_status),
                    graded_at = VALUES(graded_at)`,
                [
                    attempt.id,
                    stat.skill_id,
                    isAutoOnly ? stat.raw_score : null,
                    stat.max_score,
                    bandScore,
                    isAutoOnly ? "completed" : "pending",
                    isAutoOnly ? "completed" : "pending"
                ]
            );
        }

        await conn.commit();
        return getAttemptResult(attempt.id);
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

const getUserAttempts = async (userId) => {
    const [attempts] = await db.query(
        `SELECT
            ta.id,
            ta.test_id,
            t.title AS test_title,
            t.test_type,
            t.duration_minutes,
            ta.status,
            ta.started_at,
            ta.submitted_at,
            ta.expires_at,
            ta.created_at
         FROM test_attempts ta
         JOIN tests t ON ta.test_id = t.id
         WHERE ta.user_id = ?
         ORDER BY ta.created_at DESC, ta.id DESC`,
        [userId]
    );

    if (attempts.length === 0) {
        return [];
    }

    const attemptIds = attempts.map((a) => a.id);
    const [scores] = await db.query(
        `SELECT
            asc_tbl.attempt_id,
            asc_tbl.skill_id,
            s.code AS skill_code,
            s.name AS skill_name,
            asc_tbl.raw_score,
            asc_tbl.max_score,
            asc_tbl.band_score,
            asc_tbl.grading_status,
            asc_tbl.graded_at
         FROM attempt_scores asc_tbl
         JOIN skills s ON asc_tbl.skill_id = s.id
         WHERE asc_tbl.attempt_id IN (?)
         ORDER BY asc_tbl.skill_id ASC`,
        [attemptIds]
    );

    const scoresByAttempt = new Map();
    for (const sc of scores) {
        if (!scoresByAttempt.has(sc.attempt_id)) {
            scoresByAttempt.set(sc.attempt_id, []);
        }
        scoresByAttempt.get(sc.attempt_id).push(sc);
    }

    return attempts.map((a) => ({
        ...a,
        scores: scoresByAttempt.get(a.id) || []
    }));
};

const getAttemptResult = async (attemptId) => {
    const attempt = await findAttemptById(attemptId);
    if (!attempt) {
        return null;
    }

    const [scores] = await db.query(
        `SELECT
            asc_tbl.skill_id,
            s.code AS skill_code,
            s.name AS skill_name,
            asc_tbl.raw_score,
            asc_tbl.max_score,
            asc_tbl.band_score,
            asc_tbl.grading_status,
            asc_tbl.feedback,
            asc_tbl.graded_at
         FROM attempt_scores asc_tbl
         JOIN skills s ON asc_tbl.skill_id = s.id
         WHERE asc_tbl.attempt_id = ?
         ORDER BY asc_tbl.skill_id ASC`,
        [attemptId]
    );

    const [sections] = await db.query(
        `SELECT
            ts.id,
            ts.skill_id,
            s.code AS skill_code,
            s.name AS skill_name,
            ts.section_order,
            ts.title
         FROM test_sections ts
         JOIN skills s ON ts.skill_id = s.id
         WHERE ts.test_id = ?
         ORDER BY ts.section_order ASC`,
        [attempt.test_id]
    );

    const sectionIds = sections.map((s) => s.id);
    let passages = [];
    let groups = [];
    let questions = [];
    let correctAnswers = [];
    let userAnswers = [];
    let writingSubMap = new Map();
    let speakingSubMap = new Map();

    if (sectionIds.length > 0) {
        const [passageRows] = await db.query(
            `SELECT id, section_id, title, content_type, media_url, transcript
             FROM passages
             WHERE section_id IN (?)
             ORDER BY id ASC`,
            [sectionIds]
        );
        passages = passageRows;

        const [groupRows] = await db.query(
            `SELECT id, section_id, passage_id, title, group_order
             FROM question_groups
             WHERE section_id IN (?)
             ORDER BY group_order ASC, id ASC`,
            [sectionIds]
        );
        groups = groupRows;

        const groupIds = groups.map((g) => g.id);
        if (groupIds.length > 0) {
            const [questionRows] = await db.query(
                `SELECT
                    q.id,
                    q.group_id,
                    qt.code AS question_type_code,
                    qt.response_mode,
                    qt.grading_mode,
                    q.question_number,
                    q.prompt,
                    q.max_score
                 FROM questions q
                 JOIN question_types qt ON q.question_type_id = qt.id
                 WHERE q.group_id IN (?)
                 ORDER BY q.question_number ASC, q.id ASC`,
                [groupIds]
            );
            questions = questionRows;

            const questionIds = questions.map((q) => q.id);
            if (questionIds.length > 0) {
                const [ansRows] = await db.query(
                    `SELECT question_id, answer_text, is_primary, case_sensitive
                     FROM question_answers
                     WHERE question_id IN (?)
                     ORDER BY is_primary DESC, id ASC`,
                    [questionIds]
                );
                correctAnswers = ansRows;

                const [uaRows] = await db.query(
                    `SELECT
                        ua.question_id,
                        ua.selected_option_id,
                        qo.option_key AS selected_option_key,
                        ua.answer_text,
                        ua.is_correct,
                        ua.score_awarded,
                        ua.answered_at
                     FROM user_answers ua
                     LEFT JOIN question_options qo ON ua.selected_option_id = qo.id
                     WHERE ua.attempt_id = ?`,
                    [attemptId]
                );
                userAnswers = uaRows;

                const [writingRows] = await db.query(
                    `SELECT
                        ws.id,
                        ws.question_id,
                        ws.response_text,
                        ws.word_count,
                        ws.status,
                        ws.submitted_at,
                        sf.overall_band AS feedback_overall_band,
                        sf.criterion_scores AS feedback_criterion_scores,
                        sf.comments AS feedback_comments,
                        sf.created_at AS feedback_created_at
                     FROM writing_submissions ws
                     LEFT JOIN submission_feedback sf ON sf.writing_submission_id = ws.id
                     WHERE ws.attempt_id = ?`,
                    [attemptId]
                );
                writingSubMap = new Map(
                    writingRows.map((w) => [
                        w.question_id,
                        {
                            id: w.id,
                            response_text: w.response_text,
                            word_count: w.word_count,
                            status: w.status,
                            submitted_at: w.submitted_at,
                            feedback:
                                w.feedback_overall_band !== null
                                    ? {
                                          overall_band: w.feedback_overall_band,
                                          criterion_scores: w.feedback_criterion_scores,
                                          comments: w.feedback_comments,
                                          created_at: w.feedback_created_at
                                      }
                                    : null
                        }
                    ])
                );

                const [speakingRows] = await db.query(
                    `SELECT
                        ss.id,
                        ss.question_id,
                        ss.audio_url,
                        ss.transcript,
                        ss.duration_seconds,
                        ss.status,
                        ss.submitted_at,
                        sf.overall_band AS feedback_overall_band,
                        sf.criterion_scores AS feedback_criterion_scores,
                        sf.comments AS feedback_comments,
                        sf.created_at AS feedback_created_at
                     FROM speaking_submissions ss
                     LEFT JOIN submission_feedback sf ON sf.speaking_submission_id = ss.id
                     WHERE ss.attempt_id = ?`,
                    [attemptId]
                );
                speakingSubMap = new Map(
                    speakingRows.map((s) => [
                        s.question_id,
                        {
                            id: s.id,
                            audio_url: s.audio_url,
                            transcript: s.transcript,
                            duration_seconds: s.duration_seconds,
                            status: s.status,
                            submitted_at: s.submitted_at,
                            feedback:
                                s.feedback_overall_band !== null
                                    ? {
                                          overall_band: s.feedback_overall_band,
                                          criterion_scores: s.feedback_criterion_scores,
                                          comments: s.feedback_comments,
                                          created_at: s.feedback_created_at
                                      }
                                    : null
                        }
                    ])
                );
            }
        }
    }

    const correctMap = new Map();
    for (const ca of correctAnswers) {
        if (!correctMap.has(ca.question_id)) correctMap.set(ca.question_id, []);
        correctMap.get(ca.question_id).push(ca);
    }

    const uaMap = new Map(userAnswers.map((u) => [u.question_id, u]));
    const passagesBySection = new Map();
    for (const p of passages) {
        if (!passagesBySection.has(p.section_id)) passagesBySection.set(p.section_id, []);
        passagesBySection.get(p.section_id).push(p);
    }

    const questionsByGroup = new Map();
    for (const q of questions) {
        if (!questionsByGroup.has(q.group_id)) questionsByGroup.set(q.group_id, []);
        const ua = uaMap.get(q.id) || null;
        questionsByGroup.get(q.group_id).push({
            ...q,
            user_answer: ua,
            writing_submission: writingSubMap.get(q.id) || null,
            speaking_submission: speakingSubMap.get(q.id) || null,
            is_correct: ua ? Boolean(ua.is_correct) : q.grading_mode === "automatic" ? false : null,
            score_awarded: ua ? Number(ua.score_awarded) : 0,
            correct_answers: correctMap.get(q.id) || []
        });
    }

    const groupsBySection = new Map();
    for (const g of groups) {
        if (!groupsBySection.has(g.section_id)) groupsBySection.set(g.section_id, []);
        groupsBySection.get(g.section_id).push({
            ...g,
            questions: questionsByGroup.get(g.id) || []
        });
    }

    return {
        attempt,
        scores,
        sections: sections.map((sec) => ({
            ...sec,
            passages: passagesBySection.get(sec.id) || [],
            question_groups: groupsBySection.get(sec.id) || []
        }))
    };
};

module.exports = {
    calculateIeltsBand,
    getPublishedTestForAttempt,
    createAttempt,
    findAttemptById,
    saveDraftAnswers,
    submitAndGradeAttempt,
    getUserAttempts,
    getAttemptResult
};
