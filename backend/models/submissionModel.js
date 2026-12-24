const db = require("../config/database");

const findQuestionInTestSkill = async (testId, questionId, skillCode) => {
    const [rows] = await db.query(
        `SELECT q.id, q.group_id, ts.skill AS skill_code, q.response_mode
         FROM questions q
         JOIN question_groups qg ON q.group_id = qg.id
         JOIN test_sections ts ON qg.section_id = ts.id
         WHERE ts.test_id = ? AND q.id = ? AND ts.skill = ?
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
        `INSERT INTO submissions
         (attempt_id, question_id, submission_type, response_text, word_count, status, submitted_at)
         VALUES (
            ?, ?, 'writing', ?, ?, ?,
            CASE WHEN ? = 'submitted' THEN NOW() ELSE NULL END
         )
         ON DUPLICATE KEY UPDATE
            submission_type = 'writing',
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
        `SELECT id, attempt_id, question_id, submission_type, response_text, word_count, status, submitted_at, created_at, updated_at
         FROM submissions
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
        `INSERT INTO submissions
         (attempt_id, question_id, submission_type, audio_url, transcript, duration_seconds, status, submitted_at)
         VALUES (
            ?, ?, 'speaking', ?, ?, ?, ?,
            CASE WHEN ? = 'submitted' THEN NOW() ELSE NULL END
         )
         ON DUPLICATE KEY UPDATE
            submission_type = 'speaking',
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
        `SELECT id, attempt_id, question_id, submission_type, audio_url, transcript, duration_seconds, status, submitted_at, created_at, updated_at
         FROM submissions
         WHERE attempt_id = ? AND question_id = ?
         LIMIT 1`,
        [attemptId, questionId]
    );
    return rows[0];
};

const listAdminSubmissions = async ({ type, statusList }) => {
    const conditions = ["sub.status IN (?)"];
    const params = [statusList];

    if (type) {
        conditions.push("sub.submission_type = ?");
        params.push(type);
    }

    const [rows] = await db.query(
        `SELECT
            sub.id,
            sub.submission_type,
            sub.attempt_id,
            sub.question_id,
            sub.response_text,
            sub.word_count,
            sub.audio_url,
            sub.transcript,
            sub.duration_seconds,
            sub.status,
            sub.submitted_at,
            sub.reviewer_id,
            sub.overall_band,
            sub.criterion_scores,
            sub.comments AS feedback_comments,
            sub.reviewed_at,
            u.id AS student_id,
            u.username AS student_username,
            u.full_name AS student_full_name,
            t.id AS test_id,
            t.title AS test_title,
            q.question_number,
            q.question_text AS question_prompt,
            q.question_type AS question_type_code
         FROM submissions sub
         JOIN test_attempts ta ON sub.attempt_id = ta.id
         JOIN users u ON ta.user_id = u.id
         JOIN tests t ON ta.test_id = t.id
         JOIN questions q ON sub.question_id = q.id
         WHERE ${conditions.join(" AND ")}
         ORDER BY sub.submitted_at ASC, sub.id DESC`,
        params
    );

    return rows;
};

const submitReviewerFeedback = async ({
    type,
    submissionId,
    reviewerId,
    overallBand,
    criterionScores,
    comments
}) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [subRows] = await conn.query(
            `SELECT
                sub.id,
                sub.attempt_id,
                sub.question_id,
                sub.submission_type,
                sub.status,
                ts.skill AS skill_code,
                ta.test_id
             FROM submissions sub
             JOIN test_attempts ta ON sub.attempt_id = ta.id
             JOIN questions q ON sub.question_id = q.id
             JOIN question_groups qg ON q.group_id = qg.id
             JOIN test_sections ts ON qg.section_id = ts.id
             WHERE sub.id = ? AND sub.submission_type = ?
             LIMIT 1`,
            [submissionId, type]
        );

        if (subRows.length === 0) {
            const err = new Error("Submission not found");
            err.statusCode = 404;
            throw err;
        }

        const submission = subRows[0];
        const criterionJson = criterionScores ? JSON.stringify(criterionScores) : null;

        await conn.query(
            `UPDATE submissions
             SET reviewer_id = ?,
                 overall_band = ?,
                 criterion_scores = ?,
                 comments = ?,
                 status = 'reviewed',
                 submitted_at = COALESCE(submitted_at, NOW()),
                 reviewed_at = NOW()
             WHERE id = ?`,
            [reviewerId, overallBand, criterionJson, comments || null, submission.id]
        );

        const [bandRows] = await conn.query(
            `SELECT id, status, overall_band
             FROM submissions
             WHERE attempt_id = ? AND submission_type = ?`,
            [submission.attempt_id, type]
        );

        const [totalSkillQuestions] = await conn.query(
            `SELECT COUNT(*) AS total_questions, COALESCE(SUM(q.max_score), 0) AS max_score
             FROM questions q
             JOIN question_groups qg ON q.group_id = qg.id
             JOIN test_sections ts ON qg.section_id = ts.id
             WHERE ts.test_id = ? AND ts.skill = ?`,
            [submission.test_id, submission.skill_code]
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
             (attempt_id, skill, raw_score, max_score, band_score, grading_status, feedback, graded_at)
             VALUES (?, ?, NULL, ?, ?, ?, ?, CASE WHEN ? = 'completed' THEN NOW() ELSE NULL END)
             ON DUPLICATE KEY UPDATE
                max_score = VALUES(max_score),
                band_score = VALUES(band_score),
                grading_status = VALUES(grading_status),
                feedback = COALESCE(VALUES(feedback), feedback),
                graded_at = CASE WHEN VALUES(grading_status) = 'completed' THEN NOW() ELSE graded_at END`,
            [
                submission.attempt_id,
                submission.skill_code,
                maxScore,
                avgBand,
                gradingStatus,
                comments || null,
                gradingStatus
            ]
        );

        await conn.commit();

        const [updatedSub] = await db.query(
            `SELECT id, reviewer_id, overall_band, criterion_scores, comments, reviewed_at
             FROM submissions
             WHERE id = ?
             LIMIT 1`,
            [submission.id]
        );

        const [scoreRows] = await db.query(
            `SELECT attempt_id, skill AS skill_code, raw_score, max_score, band_score, grading_status, feedback, graded_at
             FROM attempt_scores
             WHERE attempt_id = ? AND skill = ?
             LIMIT 1`,
            [submission.attempt_id, submission.skill_code]
        );

        return {
            submission_type: type,
            submission_id: submission.id,
            status: "reviewed",
            feedback: updatedSub[0],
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
