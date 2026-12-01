const testModel = require("../models/testModel");

const VALID_TEST_TYPES = new Set(["full", "skill_practice"]);
const VALID_SKILLS = new Set(["listening", "reading", "writing", "speaking"]);

const getPublishedTests = async (req, res) => {
    try {
        const skill =
            typeof req.query.skill === "string"
                ? req.query.skill.trim().toLowerCase()
                : "";
        const testType =
            typeof req.query.test_type === "string"
                ? req.query.test_type.trim().toLowerCase()
                : "";
        const search =
            typeof req.query.search === "string"
                ? req.query.search.trim()
                : "";

        if (skill && !VALID_SKILLS.has(skill)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid skill filter. Allowed: listening, reading, writing, speaking"
            });
        }

        if (testType && !VALID_TEST_TYPES.has(testType)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid test_type filter. Allowed: full, skill_practice"
            });
        }

        const tests = await testModel.getPublishedTests({
            skill: skill || undefined,
            test_type: testType || undefined,
            search: search || undefined
        });

        res.status(200).json({
            status: "success",
            total: tests.length,
            data: tests
        });
    } catch (error) {
        console.error("Get tests error:", error.message);

        res.status(500).json({
            status: "error",
            message: "Cannot retrieve tests"
        });
    }
};

const getPublishedTestById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!/^[1-9]\d*$/.test(id)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid test ID"
            });
        }

        const test = await testModel.getPublishedTestById(id);

        if (!test) {
            return res.status(404).json({
                status: "error",
                message: "Test not found"
            });
        }

        res.status(200).json({
            status: "success",
            data: test
        });
    } catch (error) {
        console.error("Get test detail error:", error.message);

        res.status(500).json({
            status: "error",
            message: "Cannot retrieve test details"
        });
    }
};

const getPublishedTestContent = async (req, res) => {
    try {
        const { id } = req.params;

        if (!/^[1-9]\d*$/.test(id)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid test ID"
            });
        }

        const testContent = await testModel.getPublishedTestContent(id);

        if (!testContent) {
            return res.status(404).json({
                status: "error",
                message: "Test not found"
            });
        }

        res.status(200).json({
            status: "success",
            data: testContent
        });
    } catch (error) {
        console.error("Get test content error:", error.message);

        res.status(500).json({
            status: "error",
            message: "Cannot retrieve test content"
        });
    }
};

module.exports = {
    getPublishedTests,
    getPublishedTestById,
    getPublishedTestContent
};
