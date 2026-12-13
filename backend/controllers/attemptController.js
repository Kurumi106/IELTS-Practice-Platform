const attemptModel = require("../models/attemptModel");

const isPositiveInt = (val) => /^[1-9]\d*$/.test(String(val));

const loadOwnedAttempt = async (req, res, attemptId) => {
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

    return attempt;
};

const startAttempt = async (req, res) => {
    try {
        const testId = req.body.test_id;
        if (!isPositiveInt(testId)) {
            return res.status(400).json({
                status: "error",
                message: "Valid test_id is required"
            });
        }

        const test = await attemptModel.getPublishedTestForAttempt(Number(testId));
        if (!test) {
            return res.status(404).json({
                status: "error",
                message: "Published test not found"
            });
        }

        const attempt = await attemptModel.createAttempt({
            userId: req.user.id,
            testId: test.id,
            durationMinutes: test.duration_minutes
        });

        res.status(201).json({
            status: "success",
            data: attempt
        });
    } catch (error) {
        console.error("Start attempt error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot start attempt"
        });
    }
};

const saveAnswers = async (req, res) => {
    try {
        const attempt = await loadOwnedAttempt(req, res, req.params.attemptId);
        if (!attempt) return;

        if (attempt.status !== "in_progress") {
            return res.status(400).json({
                status: "error",
                message: `Cannot update answers when attempt status is '${attempt.status}'`
            });
        }

        if (attempt.expires_at && new Date(attempt.expires_at).getTime() < Date.now()) {
            return res.status(400).json({
                status: "error",
                message: "Attempt has expired; please submit the attempt"
            });
        }

        const rawAnswers = Array.isArray(req.body.answers)
            ? req.body.answers
            : req.body.question_id
                ? [req.body]
                : null;

        if (!rawAnswers || rawAnswers.length === 0) {
            return res.status(400).json({
                status: "error",
                message: "Provide an answers array or a question_id payload"
            });
        }

        const normalized = [];
        for (const item of rawAnswers) {
            if (!item || !isPositiveInt(item.question_id)) {
                return res.status(400).json({
                    status: "error",
                    message: "Each answer must include a valid question_id"
                });
            }

            if (
                item.selected_option_id !== undefined &&
                item.selected_option_id !== null &&
                !isPositiveInt(item.selected_option_id)
            ) {
                return res.status(400).json({
                    status: "error",
                    message: "selected_option_id must be a positive integer or null"
                });
            }

            normalized.push({
                question_id: Number(item.question_id),
                selected_option_id:
                    item.selected_option_id !== undefined && item.selected_option_id !== null
                        ? Number(item.selected_option_id)
                        : null,
                answer_text:
                    item.answer_text !== undefined && item.answer_text !== null
                        ? String(item.answer_text)
                        : null,
                response_data: item.response_data ?? null
            });
        }

        const saved = await attemptModel.saveDraftAnswers(
            attempt.id,
            attempt.test_id,
            normalized
        );

        res.status(200).json({
            status: "success",
            total_saved: saved.length,
            data: saved
        });
    } catch (error) {
        if (error.statusCode === 400) {
            return res.status(400).json({
                status: "error",
                message: error.message
            });
        }
        console.error("Save answers error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot save answers"
        });
    }
};

const submitAttempt = async (req, res) => {
    try {
        const attempt = await loadOwnedAttempt(req, res, req.params.attemptId);
        if (!attempt) return;

        if (attempt.status !== "in_progress") {
            return res.status(400).json({
                status: "error",
                message: `Attempt is already '${attempt.status}'`
            });
        }

        const result = await attemptModel.submitAndGradeAttempt(attempt);
        res.status(200).json({
            status: "success",
            data: result
        });
    } catch (error) {
        console.error("Submit attempt error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot submit attempt"
        });
    }
};

const getMyAttempts = async (req, res) => {
    try {
        const attempts = await attemptModel.getUserAttempts(req.user.id);
        res.status(200).json({
            status: "success",
            total: attempts.length,
            data: attempts
        });
    } catch (error) {
        console.error("Get attempts error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot retrieve attempts"
        });
    }
};

const getAttemptResult = async (req, res) => {
    try {
        const attempt = await loadOwnedAttempt(req, res, req.params.attemptId);
        if (!attempt) return;

        if (attempt.status === "in_progress") {
            return res.status(400).json({
                status: "error",
                message: "Attempt has not been submitted yet"
            });
        }

        const result = await attemptModel.getAttemptResult(attempt.id);
        res.status(200).json({
            status: "success",
            data: result
        });
    } catch (error) {
        console.error("Get attempt result error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot retrieve attempt result"
        });
    }
};

const getAttemptDraft = async (req, res) => {
    try {
        const attempt = await loadOwnedAttempt(req, res, req.params.attemptId);
        if (!attempt) return;

        const draftState = await attemptModel.getAttemptDraftState(attempt.id);
        res.status(200).json({
            status: "success",
            data: draftState
        });
    } catch (error) {
        console.error("Get attempt draft error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot retrieve attempt state"
        });
    }
};

module.exports = {
    startAttempt,
    saveAnswers,
    submitAttempt,
    getMyAttempts,
    getAttemptResult,
    getAttemptDraft
};
