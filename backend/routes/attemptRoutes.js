const express = require("express");
const router = express.Router();

const { verifyToken } = require("../middleware/authMiddleware");
const {
    startAttempt,
    saveAnswers,
    submitAttempt,
    getMyAttempts,
    getAttemptResult
} = require("../controllers/attemptController");

router.use(verifyToken);

router.get("/", getMyAttempts);
router.post("/", startAttempt);
router.put("/:attemptId/answers", saveAnswers);
router.post("/:attemptId/submit", submitAttempt);
router.get("/:attemptId/result", getAttemptResult);

module.exports = router;
