const fs = require("fs");
const attemptModel = require("../models/attemptModel");
const submissionModel = require("../models/submissionModel");

const isPositiveInt = (val) => /^[1-9]\d*$/.test(String(val));

const cleanupUploadedFile = (file) => {
    if (file && file.path) {
        fs.unlink(file.path, () => {});
    }
};

const loadEditableOwnedAttempt = async (req, res, attemptId) => {
    if (!isPositiveInt(attemptId)) {
        res.status(400).json({ status: "error", message: "Invalid attempt ID" });
        return null;
    }

    const attempt = await attemptModel.findAttemptById(Number(attemptId));
    if (!attempt) {
        res.status(404).json({ status: "error", message: "Attempt not found" });
        return null;
    }

    if (attempt.user_id !== req.user.id) {
        res.status(403).json({
            status: "error",
            message: "Forbidden: you do not own this attempt"
        });
        return null;
    }

    if (attempt.status !== "in_progress") {
        res.status(400).json({
            status: "error",
            message: `Cannot submit when attempt status is '${attempt.status}'`
        });
        return null;
    }

    if (attempt.expires_at && new Date(attempt.expires_at).getTime() < Date.now()) {
        res.status(400).json({
            status: "error",
            message: "Attempt has expired; please submit the attempt"
        });
        return null;
    }

    return attempt;
};

const saveWritingSubmission = async (req, res) => {
    try {
        const attempt = await loadEditableOwnedAttempt(req, res, req.params.attemptId);
        if (!attempt) return;

        const { questionId } = req.params;
        if (!isPositiveInt(questionId)) {
            return res.status(400).json({ status: "error", message: "Invalid question ID" });
        }

        const question = await submissionModel.findQuestionInTestSkill(
            attempt.test_id,
            Number(questionId),
            "writing"
        );
        if (!question) {
            return res.status(404).json({
                status: "error",
                message: "Writing question not found in this test"
            });
        }

        const responseText =
            typeof req.body.response_text === "string" ? req.body.response_text : "";
        const status = req.body.status === "submitted" ? "submitted" : "draft";

        if (status === "submitted" && responseText.trim().length === 0) {
            return res.status(400).json({
                status: "error",
                message: "Cannot submit an empty writing response"
            });
        }

        const trimmed = responseText.trim();
        const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;

        if (wordCount > 1000) {
            return res.status(400).json({
                status: "error",
                message: "Writing response must not exceed 1000 words"
            });
        }

        const saved = await submissionModel.upsertWritingSubmission({
            attemptId: attempt.id,
            questionId: question.id,
            responseText,
            wordCount,
            status
        });

        res.status(200).json({
            status: "success",
            data: saved
        });
    } catch (error) {
        console.error("Save writing submission error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot save writing submission"
        });
    }
};

const saveSpeakingSubmission = async (req, res) => {
    try {
        const attempt = await loadEditableOwnedAttempt(req, res, req.params.attemptId);
        if (!attempt) {
            cleanupUploadedFile(req.file);
            return;
        }

        const { questionId } = req.params;
        if (!isPositiveInt(questionId)) {
            cleanupUploadedFile(req.file);
            return res.status(400).json({ status: "error", message: "Invalid question ID" });
        }

        if (!req.file) {
            return res.status(400).json({
                status: "error",
                message: "Audio file (field 'audio') is required"
            });
        }

        const question = await submissionModel.findQuestionInTestSkill(
            attempt.test_id,
            Number(questionId),
            "speaking"
        );
        if (!question) {
            cleanupUploadedFile(req.file);
            return res.status(404).json({
                status: "error",
                message: "Speaking question not found in this test"
            });
        }

        const durationSeconds =
            req.body.duration_seconds !== undefined && req.body.duration_seconds !== ""
                ? Number(req.body.duration_seconds)
                : null;
        if (durationSeconds !== null && (!Number.isFinite(durationSeconds) || durationSeconds < 0)) {
            cleanupUploadedFile(req.file);
            return res.status(400).json({
                status: "error",
                message: "duration_seconds must be a non-negative number"
            });
        }

        const status = req.body.status === "draft" ? "draft" : "submitted";
        const transcript =
            typeof req.body.transcript === "string" ? req.body.transcript.trim() : null;
        const audioUrl = `/uploads/speaking/${req.file.filename}`;

        const saved = await submissionModel.upsertSpeakingSubmission({
            attemptId: attempt.id,
            questionId: question.id,
            audioUrl,
            transcript,
            durationSeconds: durationSeconds !== null ? Math.round(durationSeconds) : null,
            status
        });

        res.status(200).json({
            status: "success",
            data: saved
        });
    } catch (error) {
        cleanupUploadedFile(req.file);
        console.error("Save speaking submission error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot save speaking submission"
        });
    }
};

const getAdminSubmissions = async (req, res) => {
    try {
        const type =
            typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "";
        if (type && type !== "writing" && type !== "speaking") {
            return res.status(400).json({
                status: "error",
                message: "Invalid type filter. Allowed: writing, speaking"
            });
        }

        const allowedStatuses = new Set(["draft", "submitted", "under_review", "reviewed"]);
        let statusList = ["submitted", "under_review"];
        if (typeof req.query.status === "string" && req.query.status.trim()) {
            const parsed = req.query.status
                .split(",")
                .map((s) => s.trim().toLowerCase())
                .filter(Boolean);
            if (parsed.some((s) => !allowedStatuses.has(s))) {
                return res.status(400).json({
                    status: "error",
                    message: "Invalid status filter. Allowed: draft, submitted, under_review, reviewed"
                });
            }
            statusList = parsed;
        }

        const submissions = await submissionModel.listAdminSubmissions({
            type: type || undefined,
            statusList
        });

        res.status(200).json({
            status: "success",
            total: submissions.length,
            data: submissions
        });
    } catch (error) {
        console.error("Get admin submissions error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot retrieve submissions"
        });
    }
};

const gradeSubmission = async (req, res) => {
    try {
        const type = String(req.params.type || "").toLowerCase();
        const { id } = req.params;

        if (type !== "writing" && type !== "speaking") {
            return res.status(400).json({
                status: "error",
                message: "Submission type must be 'writing' or 'speaking'"
            });
        }

        if (!isPositiveInt(id)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid submission ID"
            });
        }

        const rawBand = Number(req.body.overall_band);
        if (
            !Number.isFinite(rawBand) ||
            rawBand < 0 ||
            rawBand > 9 ||
            Math.round(rawBand * 2) !== rawBand * 2
        ) {
            return res.status(400).json({
                status: "error",
                message: "overall_band must be a number between 0.0 and 9.0 in 0.5 steps"
            });
        }

        const criterionScores =
            req.body.criterion_scores && typeof req.body.criterion_scores === "object"
                ? req.body.criterion_scores
                : null;
        const comments = typeof req.body.comments === "string" ? req.body.comments.trim() : null;

        const result = await submissionModel.submitReviewerFeedback({
            type,
            submissionId: Number(id),
            reviewerId: req.user.id,
            overallBand: rawBand,
            criterionScores,
            comments
        });

        res.status(200).json({
            status: "success",
            data: result
        });
    } catch (error) {
        if (error.statusCode === 404) {
            return res.status(404).json({
                status: "error",
                message: error.message
            });
        }
        console.error("Grade submission error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot submit feedback"
        });
    }
};

module.exports = {
    saveWritingSubmission,
    saveSpeakingSubmission,
    getAdminSubmissions,
    gradeSubmission
};
