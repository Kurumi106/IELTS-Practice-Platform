const express = require("express");
const router = express.Router();

const { verifyToken, requireRole } = require("../middleware/authMiddleware");
const {
    getAdminSubmissions,
    gradeSubmission
} = require("../controllers/submissionController");
const {
    getAdminTests,
    createAdminTest,
    importAdminTests,
    updateAdminTest,
    deleteAdminTest
} = require("../controllers/adminTestController");

router.use(verifyToken);

// Teacher & Admin: Chấm bài Writing & Speaking
router.get("/submissions", requireRole("admin", "teacher"), getAdminSubmissions);
router.post(
    "/submissions/:type/:id/feedback",
    requireRole("admin", "teacher"),
    gradeSubmission
);

// Admin only: Quản lý đề thi
router.get("/tests", requireRole("admin"), getAdminTests);
router.post("/tests", requireRole("admin"), createAdminTest);
router.post("/tests/import", requireRole("admin"), importAdminTests);
router.patch("/tests/:id", requireRole("admin"), updateAdminTest);
router.delete("/tests/:id", requireRole("admin"), deleteAdminTest);

module.exports = router;
