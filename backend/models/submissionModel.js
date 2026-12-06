const db = require("../config/database");

const findQuestionInTestSkill = async (testId, questionId, skillCode) => {
    const [rows] = await db.query(
        `SELECT q.id, q.group_id, ts.skill_id, s.code AS skill_code, qt.response_mode
         FROM questions q
         JOIN question_groups qg ON q.group_id = qg.id
         JOIN test_sections ts ON qg.section_id = ts.id
         JOIN skills s ON ts.skill_id = s.id
         JOIN question_types qt ON q.question_type_id = qt.id
         WHERE ts.test_id = ? AND q.id = ? AND s.code = ?
         LIMIT 1`,
        [testId, questionId, skillCode]
    );
    return rows[0] || null;
};

const upsertWritingSubmission = async ({
    attemptId,
    questionId,
    responseText,
    wordCount,
    status
}) => {
    await db.query(
        `INSERT INTO writing_submissions
         (attempt_id, question_id, response_text, word_count, status, submitted_at)
         VALUES (
            ?, ?, ?, ?, ?,
            CASE WHEN ? = 'submitted' THEN NOW() ELSE NULL END
         )
         ON DUPLICATE KEY UPDATE
            response_text = VALUES(response_text),
            word_count = VALUES(word_count),
            status = VALUES(status),
            submitted_at = CASE
                WHEN VALUES(status) = 'submitted' THEN COALESCE(submitted_at, NOW())
                ELSE submitted_at
            END`,
        [attemptId, questionId, responseText, wordCount, status, status]
    );

    const [rows] = await db.query(
        `SELECT id, attempt_id, question_id, response_text, word_count, status, submitted_at, created_at, updated_at
         FROM writing_submissions
         WHERE attempt_id = ? AND question_id = ?
         LIMIT 1`,
        [attemptId, questionId]
    );
    return rows[0];
};

const upsertSpeakingSubmission = async ({
    attemptId,
    questionId,
    audioUrl,
    transcript,
    durationSeconds,
    status
}) => {
    await db.query(
        `INSERT INTO speaking_submissions
         (attempt_id, question_id, audio_url, transcript, duration_seconds, status, submitted_at)
         VALUES (
            ?, ?, ?, ?, ?, ?,
            CASE WHEN ? = 'submitted' THEN NOW() ELSE NULL END
         )
         ON DUPLICATE KEY UPDATE
            audio_url = VALUES(audio_url),
            transcript = VALUES(transcript),
            duration_seconds = VALUES(duration_seconds),
            status = VALUES(status),
            submitted_at = CASE
                WHEN VALUES(status) = 'submitted' THEN COALESCE(submitted_at, NOW())
                ELSE submitted_at
            END`,
        [
            attemptId,
            questionId,
            audioUrl,
            transcript || null,
            durationSeconds ?? null,
            status,
            status
        ]
    );

    const [rows] = await db.query(
        `SELECT id, attempt_id, question_id, audio_url, transcript, duration_seconds, status, submitted_at, created_at, updated_at
         FROM speaking_submissions
         WHERE attempt_id = ? AND question_id = ?
         LIMIT 1`,
        [attemptId, questionId]
    );
    return rows[0];
};

const listAdminSubmissions = async ({ type, statusList }) => {
    const results = [];

    if (!type || type === "writing") {
        const [writingRows] = await db.query(
            `SELECT
                'writing' AS submission_type,
                ws.id,
                ws.attempt_id,
                ws.question_id,
                ws.response_text,
                ws.word_count,
                ws.status,
                ws.submitted_at,
                u.id AS student_id,
                u.username AS student_username,
                u.full_name AS student_full_name,
                t.id AS test_id,
                t.title AS test_title,
                q.question_number,
                q.prompt AS question_prompt,
                qt.code AS question_type_code,
                sf.id AS feedback_id,
                sf.overall_band,
                sf.criterion_scores,
                sf.comments AS feedback_comments,
                sf.reviewer_id
             FROM writing_submissions ws
             JOIN test_attempts ta ON ws.attempt_id = ta.id
             JOIN users u ON ta.user_id = u.id
             JOIN tests t ON ta.test_id = t.id
             JOIN questions q ON ws.question_id = q.id
             JOIN question_types qt ON q.question_type_id = qt.id
             LEFT JOIN submission_feedback sf ON sf.writing_submission_id = ws.id
             WHERE ws.status IN (?)
             ORDER BY ws.submitted_at ASC, ws.id DESC`,
            [statusList]
        );
        results.push(...writingRows);
    }

    if (!type || type === "speaking") {
        const [speakingRows] = await db.query(
            `SELECT
                'speaking' AS submission_type,
                ss.id,
                ss.attempt_id,
                ss.question_id,
                ss.audio_url,
                ss.transcript,
                ss.duration_seconds,
                ss.status,
                ss.submitted_at,
                u.id AS student_id,
                u.username AS student_username,
                u.full_name AS student_full_name,
                t.id AS test_id,
                t.title AS test_title,
                q.question_number,
                q.prompt AS question_prompt,
                qt.code AS question_type_code,
                sf.id AS feedback_id,
                sf.overall_band,
                sf.criterion_scores,
                sf.comments AS feedback_comments,
                sf.reviewer_id
             FROM speaking_submissions ss
             JOIN test_attempts ta ON ss.attempt_id = ta.id
             JOIN users u ON ta.user_id = u.id
             JOIN tests t ON ta.test_id = t.id
             JOIN questions q ON ss.question_id = q.id
             JOIN question_types qt ON q.question_type_id = qt.id
             LEFT JOIN submission_feedback sf ON sf.speaking_submission_id = ss.id
             WHERE ss.status IN (?)
             ORDER BY ss.submitted_at ASC, ss.id DESC`,
            [statusList]
        );
        results.push(...speakingRows);
    }

    return results;
};

const submitReviewerFeedback = async ({
    type,
    submissionId,
    reviewerId,
    overallBand,
    criterionScores,
    comments
}) => {
    const isWriting = type === "writing";
    const subTable = isWriting ? "writing_submissions" : "speaking_submissions";
    const fkCol = isWriting ? "writing_submission_id" : "speaking_submission_id";

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [subRows] = await conn.query(
            `SELECT
                sub.id,
                sub.attempt_id,
                sub.question_id,
                sub.status,
                ts.skill_id,
                ta.test_id
             FROM ${subTable} sub
             JOIN test_attempts ta ON sub.attempt_id = ta.id
             JOIN questions q ON sub.question_id = q.id
             JOIN question_groups qg ON q.group_id = qg.id
             JOIN test_sections ts ON qg.section_id = ts.id
             WHERE sub.id = ?
             LIMIT 1`,
            [submissionId]
        );

        if (subRows.length === 0) {
            const err = new Error("Submission not found");
            err.statusCode = 404;
            throw err;
        }

        const submission = subRows[0];
        const criterionJson = criterionScores ? JSON.stringify(criterionScores) : null;

        await conn.query(
            `INSERT INTO submission_feedback
             (${fkCol}, reviewer_id, overall_band, criterion_scores, comments)
             VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                reviewer_id = VALUES(reviewer_id),
                overall_band = VALUES(overall_band),
                criterion_scores = VALUES(criterion_scores),
                comments = VALUES(comments)`,
            [submission.id, reviewerId, overallBand, criterionJson, comments || null]
        );

        await conn.query(
            `UPDATE ${subTable}
             SET status = 'reviewed',
                 submitted_at = COALESCE(submitted_at, NOW())
             WHERE id = ?`,
            [submission.id]
        );

        const [bandRows] = await conn.query(
            `SELECT
                sub.id,
                sub.status,
                sf.overall_band
             FROM ${subTable} sub
             LEFT JOIN submission_feedback sf ON sf.${fkCol} = sub.id
             WHERE sub.attempt_id = ?`,
            [submission.attempt_id]
        );

        const [totalSkillQuestions] = await conn.query(
            `SELECT COUNT(*) AS total_questions, COALESCE(SUM(q.max_score), 0) AS max_score
             FROM questions q
             JOIN question_groups qg ON q.group_id = qg.id
             JOIN test_sections ts ON qg.section_id = ts.id
             WHERE ts.test_id = ? AND ts.skill_id = ?`,
            [submission.test_id, submission.skill_id]
        );

        const reviewedBands = bandRows
            .filter((r) => r.status === "reviewed" && r.overall_band !== null)
            .map((r) => Number(r.overall_band));

        const avgBand =
            reviewedBands.length > 0
                ? Math.round(
                      (reviewedBands.reduce((a, b) => a + b, 0) / reviewedBands.length) * 2
                  ) / 2
                : null;

        const expectedCount = Number(totalSkillQuestions[0].total_questions || 0);
        const allReviewed =
            expectedCount > 0 &&
            reviewedBands.length >= expectedCount &&
            bandRows.every((r) => r.status === "reviewed");

        const gradingStatus = allReviewed ? "completed" : "in_progress";
        const maxScore = Number(totalSkillQuestions[0].max_score || 0);

        await conn.query(
            `INSERT INTO attempt_scores
             (attempt_id, skill_id, raw_score, max_score, band_score, grading_status, feedback, graded_at)
             VALUES (?, ?, NULL, ?, ?, ?, ?, CASE WHEN ? = 'completed' THEN NOW() ELSE NULL END)
             ON DUPLICATE KEY UPDATE
                max_score = VALUES(max_score),
                band_score = VALUES(band_score),
                grading_status = VALUES(grading_status),
                feedback = COALESCE(VALUES(feedback), feedback),
                graded_at = CASE WHEN VALUES(grading_status) = 'completed' THEN NOW() ELSE graded_at END`,
            [
                submission.attempt_id,
                submission.skill_id,
                maxScore,
                avgBand,
                gradingStatus,
                comments || null,
                gradingStatus
            ]
        );

        await conn.commit();

        const [feedbackRows] = await db.query(
            `SELECT id, ${fkCol}, reviewer_id, overall_band, criterion_scores, comments, created_at, updated_at
             FROM submission_feedback
             WHERE ${fkCol} = ?
             LIMIT 1`,
            [submission.id]
        );

        const [scoreRows] = await db.query(
            `SELECT attempt_id, skill_id, raw_score, max_score, band_score, grading_status, feedback, graded_at
             FROM attempt_scores
             WHERE attempt_id = ? AND skill_id = ?
             LIMIT 1`,
            [submission.attempt_id, submission.skill_id]
        );

        return {
            submission_type: type,
            submission_id: submission.id,
            status: "reviewed",
            feedback: feedbackRows[0],
            attempt_score: scoreRows[0]
        };
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

module.exports = {
    findQuestionInTestSkill,
    upsertWritingSubmission,
    upsertSpeakingSubmission,
    listAdminSubmissions,
    submitReviewerFeedback
};
