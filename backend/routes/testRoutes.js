const express = require("express");
const router = express.Router();

const {
    getPublishedTests,
    getPublishedTestById,
    getPublishedTestContent
} = require("../controllers/testController");

// Lấy danh sách đề thi đã xuất bản (hỗ trợ ?skill=&test_type=&search=)
router.get("/", getPublishedTests);

// Lấy toàn bộ nội dung đề thi (passages, question_groups, questions, options; ẩn đáp án & transcript)
router.get("/:id/content", getPublishedTestContent);

// Lấy chi tiết một đề thi (metadata + sections)
router.get("/:id", getPublishedTestById);

module.exports = router;
