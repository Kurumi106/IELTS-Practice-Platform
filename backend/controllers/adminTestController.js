const adminTestModel = require("../models/adminTestModel");

const isPositiveInt = (val) => /^[1-9]\d*$/.test(String(val));
const VALID_TEST_TYPES = new Set(["full", "skill_practice"]);
const VALID_STATUSES = new Set(["draft", "published", "archived"]);
const VALID_SKILLS = new Set(["listening", "reading", "writing", "speaking"]);

const getAdminTests = async (req, res) => {
    try {
        const tests = await adminTestModel.getAllTestsForAdmin();
        res.status(200).json({
            status: "success",
            total: tests.length,
            data: tests
        });
    } catch (error) {
        console.error("Admin list tests error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot retrieve tests"
        });
    }
};

const createAdminTest = async (req, res) => {
    try {
        const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
        const description =
            typeof req.body.description === "string" ? req.body.description.trim() : null;
        const testType =
            typeof req.body.test_type === "string" ? req.body.test_type.trim() : "full";
        const status =
            typeof req.body.status === "string" ? req.body.status.trim() : "draft";

        if (!title || title.length > 255) {
            return res.status(400).json({
                status: "error",
                message: "Test title is required (max 255 characters)"
            });
        }

        if (!VALID_TEST_TYPES.has(testType)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid test_type. Allowed: full, skill_practice"
            });
        }

        if (!VALID_STATUSES.has(status)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid status. Allowed: draft, published, archived"
            });
        }

        let durationMinutes = null;
        if (req.body.duration_minutes !== undefined && req.body.duration_minutes !== "" && req.body.duration_minutes !== null) {
            const parsed = Number(req.body.duration_minutes);
            if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 600) {
                return res.status(400).json({
                    status: "error",
                    message: "duration_minutes must be an integer between 1 and 600"
                });
            }
            durationMinutes = parsed;
        }

        const rawSkills = Array.isArray(req.body.skills)
            ? req.body.skills
            : testType === "full"
                ? ["listening", "reading", "writing", "speaking"]
                : [];
        const skills = [...new Set(rawSkills.map((s) => String(s).trim().toLowerCase()))];

        if (skills.some((s) => !VALID_SKILLS.has(s))) {
            return res.status(400).json({
                status: "error",
                message: "Invalid skill in skills array"
            });
        }

        const created = await adminTestModel.createTestWithSections({
            title,
            description,
            testType,
            durationMinutes,
            status,
            createdBy: req.user.id,
            skills
        });

        res.status(201).json({
            status: "success",
            data: created
        });
    } catch (error) {
        console.error("Create admin test error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot create test"
        });
    }
};

const importAdminTests = async (req, res) => {
    try {
        const payload = req.body;
        if (!payload || (typeof payload !== "object")) {
            return res.status(400).json({
                status: "error",
                message: "Request body must be a test JSON object or array"
            });
        }

        const items = Array.isArray(payload) ? payload : [payload];
        if (items.length === 0 || items.some((t) => !t || typeof t.title !== "string" || !t.title.trim())) {
            return res.status(400).json({
                status: "error",
                message: "Each test entry must include a valid title"
            });
        }

        const imported = await adminTestModel.importTestPayload(payload, req.user.id);
        res.status(201).json({
            status: "success",
            data: imported
        });
    } catch (error) {
        if (
            error.message.startsWith("Unknown ") ||
            error.message.includes("not found in section")
        ) {
            return res.status(400).json({
                status: "error",
                message: error.message
            });
        }
        console.error("Import admin tests error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot import test JSON"
        });
    }
};

const updateAdminTest = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isPositiveInt(id)) {
            return res.status(400).json({ status: "error", message: "Invalid test ID" });
        }

        const fields = {};
        if (req.body.title !== undefined) {
            const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
            if (!title || title.length > 255) {
                return res.status(400).json({
                    status: "error",
                    message: "Title must be 1-255 characters"
                });
            }
            fields.title = title;
        }
        if (req.body.description !== undefined) {
            fields.description =
                typeof req.body.description === "string" ? req.body.description.trim() : null;
        }
        if (req.body.test_type !== undefined) {
            if (!VALID_TEST_TYPES.has(req.body.test_type)) {
                return res.status(400).json({
                    status: "error",
                    message: "Invalid test_type"
                });
            }
            fields.test_type = req.body.test_type;
        }
        if (req.body.duration_minutes !== undefined) {
            if (req.body.duration_minutes === null || req.body.duration_minutes === "") {
                fields.duration_minutes = null;
            } else {
                const parsed = Number(req.body.duration_minutes);
                if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 600) {
                    return res.status(400).json({
                        status: "error",
                        message: "duration_minutes must be an integer between 1 and 600"
                    });
                }
                fields.duration_minutes = parsed;
            }
        }
        if (req.body.status !== undefined) {
            if (!VALID_STATUSES.has(req.body.status)) {
                return res.status(400).json({
                    status: "error",
                    message: "Invalid status. Allowed: draft, published, archived"
                });
            }
            fields.status = req.body.status;
        }

        if (Object.keys(fields).length === 0) {
            return res.status(400).json({
                status: "error",
                message: "No valid fields provided to update"
            });
        }

        const updated = await adminTestModel.updateTest(Number(id), fields);
        if (!updated) {
            return res.status(404).json({ status: "error", message: "Test not found" });
        }

        res.status(200).json({
            status: "success",
            data: updated
        });
    } catch (error) {
        console.error("Update admin test error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot update test"
        });
    }
};

const deleteAdminTest = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isPositiveInt(id)) {
            return res.status(400).json({ status: "error", message: "Invalid test ID" });
        }

        const deleted = await adminTestModel.deleteTestCascade(Number(id));
        if (!deleted) {
            return res.status(404).json({ status: "error", message: "Test not found" });
        }

        res.status(200).json({
            status: "success",
            data: deleted
        });
    } catch (error) {
        console.error("Delete admin test error:", error.message);
        res.status(500).json({
            status: "error",
            message: "Cannot delete test"
        });
    }
};

const getAdminTestEditor = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isPositiveInt(id)) {
            return res.status(400).json({ status: "error", message: "Invalid test ID" });
        }

        const data = await adminTestModel.getTestEditorData(Number(id));
        if (!data) {
            return res.status(404).json({ status: "error", message: "Test not found" });
        }

        res.status(200).json({ status: "success", data });
    } catch (error) {
        console.error("Get admin test editor error:", error.message);
        res.status(500).json({ status: "error", message: "Cannot load test editor" });
    }
};

const createAdminQuestion = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isPositiveInt(id)) {
            return res.status(400).json({ status: "error", message: "Invalid test ID" });
        }

        const sectionId = Number(req.body.section_id);
        const groupId = req.body.group_id ? Number(req.body.group_id) : null;
        const questionNumber = Number(req.body.question_number);
        const questionType = typeof req.body.question_type === "string" ? req.body.question_type.trim() : "";
        const questionText = typeof req.body.question_text === "string" ? req.body.question_text.trim() : "";
        const maxScore = req.body.max_score !== undefined ? Number(req.body.max_score) : 1.0;

        if (!Number.isInteger(sectionId) || sectionId <= 0) {
            return res.status(400).json({ status: "error", message: "Valid section_id is required" });
        }
        if (!Number.isInteger(questionNumber) || questionNumber <= 0) {
            return res.status(400).json({ status: "error", message: "question_number must be a positive integer" });
        }
        if (!questionType || !questionText) {
            return res.status(400).json({ status: "error", message: "question_type and question_text are required" });
        }

        const created = await adminTestModel.createQuestionInTest({
            testId: Number(id),
            sectionId,
            groupId,
            questionType,
            questionNumber,
            questionText,
            maxScore: Number.isFinite(maxScore) ? maxScore : 1.0,
            options: Array.isArray(req.body.options) ? req.body.options : [],
            answers: Array.isArray(req.body.answers) ? req.body.answers : []
        });

        if (!created) {
            return res.status(404).json({ status: "error", message: "Section not found in this test" });
        }

        res.status(201).json({ status: "success", data: created });
    } catch (error) {
        if (error.message.startsWith("Unknown ") || error.message.includes("not found")) {
            return res.status(400).json({ status: "error", message: error.message });
        }
        console.error("Create admin question error:", error.message);
        res.status(500).json({ status: "error", message: "Cannot create question" });
    }
};

const updateAdminQuestion = async (req, res) => {
    try {
        const { questionId } = req.params;
        if (!isPositiveInt(questionId)) {
            return res.status(400).json({ status: "error", message: "Invalid question ID" });
        }

        const questionNumber = Number(req.body.question_number);
        const questionType = typeof req.body.question_type === "string" ? req.body.question_type.trim() : "";
        const questionText = typeof req.body.question_text === "string" ? req.body.question_text.trim() : "";
        const maxScore = req.body.max_score !== undefined ? Number(req.body.max_score) : 1.0;

        if (!Number.isInteger(questionNumber) || questionNumber <= 0) {
            return res.status(400).json({ status: "error", message: "question_number must be a positive integer" });
        }
        if (!questionType || !questionText) {
            return res.status(400).json({ status: "error", message: "question_type and question_text are required" });
        }

        const updated = await adminTestModel.updateQuestionById({
            questionId: Number(questionId),
            questionType,
            questionNumber,
            questionText,
            maxScore: Number.isFinite(maxScore) ? maxScore : 1.0,
            options: Array.isArray(req.body.options) ? req.body.options : undefined,
            answers: Array.isArray(req.body.answers) ? req.body.answers : undefined
        });

        if (!updated) {
            return res.status(404).json({ status: "error", message: "Question not found" });
        }

        res.status(200).json({ status: "success", data: updated });
    } catch (error) {
        if (error.message.startsWith("Unknown ")) {
            return res.status(400).json({ status: "error", message: error.message });
        }
        console.error("Update admin question error:", error.message);
        res.status(500).json({ status: "error", message: "Cannot update question" });
    }
};

const deleteAdminQuestion = async (req, res) => {
    try {
        const { questionId } = req.params;
        if (!isPositiveInt(questionId)) {
            return res.status(400).json({ status: "error", message: "Invalid question ID" });
        }

        const deleted = await adminTestModel.deleteQuestionById(Number(questionId));
        if (!deleted) {
            return res.status(404).json({ status: "error", message: "Question not found" });
        }

        res.status(200).json({ status: "success", data: { id: Number(questionId) } });
    } catch (error) {
        console.error("Delete admin question error:", error.message);
        res.status(500).json({ status: "error", message: "Cannot delete question" });
    }
};

module.exports = {
    getAdminTests,
    createAdminTest,
    importAdminTests,
    updateAdminTest,
    deleteAdminTest,
    getAdminTestEditor,
    createAdminQuestion,
    updateAdminQuestion,
    deleteAdminQuestion
};
