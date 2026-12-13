const express = require("express");
const router = express.Router();

const { verifyToken } = require("../middleware/authMiddleware");
const { handleSpeakingAudioUpload } = require("../middleware/uploadMiddleware");
const {
    startAttempt,
    saveAnswers,
    submitAttempt,
    getMyAttempts,
    getAttemptResult,
    getAttemptDraft
} = require("../controllers/attemptController");
const {
    saveWritingSubmission,
    saveSpeakingSubmission
} = require("../controllers/submissionController");

router.use(verifyToken);

router.get("/", getMyAttempts);
router.post("/", startAttempt);
router.get("/:attemptId", getAttemptDraft);
router.put("/:attemptId/answers", saveAnswers);
router.put("/:attemptId/writing/:questionId", saveWritingSubmission);
router.post(
    "/:attemptId/speaking/:questionId",
    handleSpeakingAudioUpload,
    saveSpeakingSubmission
);
router.post("/:attemptId/submit", submitAttempt);
router.get("/:attemptId/result", getAttemptResult);

module.exports = router;
