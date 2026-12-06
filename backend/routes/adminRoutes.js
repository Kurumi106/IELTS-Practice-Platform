const express = require("express");
const router = express.Router();

const { verifyToken, requireRole } = require("../middleware/authMiddleware");
const {
    getAdminSubmissions,
    gradeSubmission
} = require("../controllers/submissionController");

router.use(verifyToken, requireRole("admin"));

router.get("/submissions", getAdminSubmissions);
router.post("/submissions/:type/:id/feedback", gradeSubmission);

module.exports = router;
