const fs = require("fs");
const path = require("path");
const { SKILL_NAME_BY_CODE, getQuestionTypeMeta } = require("../../config/ieltsMeta");

const VALID_TEST_TYPES = new Set(["full", "skill_practice"]);
const VALID_STATUSES = new Set(["draft", "published", "archived"]);
const VALID_CONTENT_TYPES = new Set(["text", "audio", "image", "mixed"]);
const BACKEND_ROOT = path.resolve(__dirname, "../..");

/**
 * Validate a single test JSON object or array of test objects against the platform schema.
 * Optionally verifies that local `/uploads/...` media files exist on disk.
 */
function validateTestPayload(payload, options = {}) {
    const { checkMediaFiles = true } = options;
    const tests = Array.isArray(payload) ? payload : [payload];
    const errors = [];

    if (tests.length === 0) {
        errors.push("Payload must contain at least one test object.");
        return errors;
    }

    tests.forEach((test, tIdx) => {
        const prefix = `Test[${tIdx}] (${test?.title || "untitled"})`;
        if (!test || typeof test !== "object") {
            errors.push(`${prefix}: must be an object.`);
            return;
        }
        if (!test.title || typeof test.title !== "string" || !test.title.trim()) {
            errors.push(`${prefix}: missing non-empty "title".`);
        }
        if (!VALID_TEST_TYPES.has(test.test_type)) {
            errors.push(`${prefix}: invalid test_type "${test.test_type}".`);
        }
        if (test.status && !VALID_STATUSES.has(test.status)) {
            errors.push(`${prefix}: invalid status "${test.status}".`);
        }
        if (!Number.isInteger(test.duration_minutes) || test.duration_minutes <= 0) {
            errors.push(`${prefix}: duration_minutes must be a positive integer.`);
        }
        if (!Array.isArray(test.sections) || test.sections.length === 0) {
            errors.push(`${prefix}: sections must be a non-empty array.`);
            return;
        }

        test.sections.forEach((sec, sIdx) => {
            const secPrefix = `${prefix} -> Section[${sIdx}] (${sec?.skill_code || "?"})`;
            if (!SKILL_NAME_BY_CODE[sec.skill_code]) {
                errors.push(`${secPrefix}: unknown skill_code "${sec.skill_code}".`);
            }
            if (!Number.isInteger(sec.section_order) || sec.section_order <= 0) {
                errors.push(`${secPrefix}: section_order must be a positive integer.`);
            }
            if (!sec.title || typeof sec.title !== "string") {
                errors.push(`${secPrefix}: missing section title.`);
            }

            const passageTitles = new Set();
            for (const p of sec.passages || []) {
                if (!p.title || typeof p.title !== "string") {
                    errors.push(`${secPrefix}: passage missing title.`);
                    continue;
                }
                passageTitles.add(p.title);
                if (p.content_type && !VALID_CONTENT_TYPES.has(p.content_type)) {
                    errors.push(`${secPrefix} -> Passage "${p.title}": invalid content_type "${p.content_type}".`);
                }
                if (checkMediaFiles && p.media_url && p.media_url.startsWith("/uploads/")) {
                    const filePath = path.join(BACKEND_ROOT, p.media_url.replace(/^\//, ""));
                    if (!fs.existsSync(filePath)) {
                        errors.push(`${secPrefix} -> Passage "${p.title}": missing media file "${p.media_url}".`);
                    }
                }
            }

            if (!Array.isArray(sec.question_groups) || sec.question_groups.length === 0) {
                errors.push(`${secPrefix}: question_groups must be a non-empty array.`);
                return;
            }

            const seenNumbers = new Set();
            sec.question_groups.forEach((group, gIdx) => {
                const gPrefix = `${secPrefix} -> Group[${gIdx}]`;
                if (!group.title) {
                    errors.push(`${gPrefix}: missing group title.`);
                }
                if (group.passage_title && !passageTitles.has(group.passage_title)) {
                    errors.push(`${gPrefix}: passage_title "${group.passage_title}" not found in section passages.`);
                }
                if (!Array.isArray(group.questions) || group.questions.length === 0) {
                    errors.push(`${gPrefix}: questions must be a non-empty array.`);
                    return;
                }

                group.questions.forEach((q, qIdx) => {
                    const qPrefix = `${gPrefix} -> Q[${q?.question_number ?? qIdx}]`;
                    const meta = getQuestionTypeMeta(q.question_type);
                    if (!meta) {
                        errors.push(`${qPrefix}: unknown question_type "${q.question_type}".`);
                    }
                    if (!Number.isInteger(q.question_number) || q.question_number <= 0) {
                        errors.push(`${qPrefix}: question_number must be a positive integer.`);
                    } else if (seenNumbers.has(q.question_number)) {
                        errors.push(`${qPrefix}: duplicate question_number ${q.question_number} in section.`);
                    } else {
                        seenNumbers.add(q.question_number);
                    }
                    if (!q.question_text || typeof q.question_text !== "string") {
                        errors.push(`${qPrefix}: missing question_text.`);
                    }
                    if (meta?.response_mode === "choice" && (!Array.isArray(q.options) || q.options.length < 2)) {
                        errors.push(`${qPrefix}: choice question requires at least 2 options.`);
                    }
                    if (meta?.grading_mode === "automatic" && (!Array.isArray(q.answers) || q.answers.length === 0)) {
                        errors.push(`${qPrefix}: automatic-graded question requires at least 1 answer.`);
                    }
                });
            });
        });
    });

    return errors;
}

function collectJsonFiles(targetPath) {
    const resolved = path.resolve(process.cwd(), targetPath);
    if (!fs.existsSync(resolved)) {
        throw new Error(`Path not found: ${resolved}`);
    }
    const stat = fs.statSync(resolved);
    if (stat.isFile()) {
        return [resolved];
    }

    const files = [];
    for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
        const full = path.join(resolved, entry.name);
        if (entry.isDirectory()) {
            files.push(...collectJsonFiles(full));
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".json")) {
            files.push(full);
        }
    }
    return files.sort();
}

function runCli() {
    const target = process.argv[2] || "database/seeds";
    const files = collectJsonFiles(target);
    if (files.length === 0) {
        console.error("No JSON files found in:", target);
        process.exit(1);
    }

    let totalErrors = 0;
    for (const file of files) {
        const payload = JSON.parse(fs.readFileSync(file, "utf8"));
        const errors = validateTestPayload(payload, { checkMediaFiles: true });
        if (errors.length > 0) {
            totalErrors += errors.length;
            console.error(`INVALID ${path.relative(BACKEND_ROOT, file)}:`);
            errors.forEach((err) => console.error(`  - ${err}`));
        } else {
            console.log(`OK ${path.relative(BACKEND_ROOT, file)}`);
        }
    }

    if (totalErrors > 0) {
        process.exit(1);
    }
    console.log(`Validated ${files.length} JSON file(s) with 0 errors.`);
}

if (require.main === module) {
    runCli();
}

module.exports = {
    validateTestPayload,
    collectJsonFiles
};
