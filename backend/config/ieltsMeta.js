const SKILLS = [
    { id: 1, code: "listening", name: "Listening" },
    { id: 2, code: "reading", name: "Reading" },
    { id: 3, code: "writing", name: "Writing" },
    { id: 4, code: "speaking", name: "Speaking" }
];

const SKILL_NAME_BY_CODE = Object.fromEntries(SKILLS.map((s) => [s.code, s.name]));

const QUESTION_TYPES = {
    // Listening & Reading shared / specific types
    multiple_choice: {
        name: "Multiple Choice",
        response_mode: "choice",
        grading_mode: "automatic"
    },
    matching: {
        name: "Matching",
        response_mode: "choice",
        grading_mode: "automatic"
    },
    map_labelling: {
        name: "Plan/Map/Diagram Labelling",
        response_mode: "text",
        grading_mode: "automatic"
    },
    form_completion: {
        name: "Form Completion",
        response_mode: "text",
        grading_mode: "automatic"
    },
    note_completion: {
        name: "Note Completion",
        response_mode: "text",
        grading_mode: "automatic"
    },
    table_completion: {
        name: "Table Completion",
        response_mode: "text",
        grading_mode: "automatic"
    },
    flow_chart_completion: {
        name: "Flow-chart Completion",
        response_mode: "text",
        grading_mode: "automatic"
    },
    sentence_completion: {
        name: "Sentence Completion",
        response_mode: "text",
        grading_mode: "automatic"
    },
    short_answer: {
        name: "Short Answer",
        response_mode: "text",
        grading_mode: "automatic"
    },
    true_false_not_given: {
        name: "True/False/Not Given",
        response_mode: "choice",
        grading_mode: "automatic"
    },
    yes_no_not_given: {
        name: "Yes/No/Not Given",
        response_mode: "choice",
        grading_mode: "automatic"
    },
    matching_headings: {
        name: "Matching Headings",
        response_mode: "choice",
        grading_mode: "automatic"
    },
    matching_information: {
        name: "Matching Information",
        response_mode: "choice",
        grading_mode: "automatic"
    },
    matching_features: {
        name: "Matching Features",
        response_mode: "choice",
        grading_mode: "automatic"
    },
    matching_sentence_endings: {
        name: "Matching Sentence Endings",
        response_mode: "choice",
        grading_mode: "automatic"
    },
    summary_completion: {
        name: "Summary Completion",
        response_mode: "text",
        grading_mode: "automatic"
    },
    diagram_labelling: {
        name: "Diagram Labelling",
        response_mode: "text",
        grading_mode: "automatic"
    },

    // Writing
    task1_general: {
        name: "Writing Task 1",
        response_mode: "essay",
        grading_mode: "assisted"
    },
    task2_essay: {
        name: "Writing Task 2",
        response_mode: "essay",
        grading_mode: "assisted"
    },

    // Speaking
    part1: {
        name: "Speaking Part 1",
        response_mode: "spoken",
        grading_mode: "assisted"
    },
    part2: {
        name: "Speaking Part 2",
        response_mode: "spoken",
        grading_mode: "assisted"
    },
    part3: {
        name: "Speaking Part 3",
        response_mode: "spoken",
        grading_mode: "assisted"
    }
};

const getSkillName = (code) => SKILL_NAME_BY_CODE[code] || code;

const getQuestionTypeMeta = (code) => QUESTION_TYPES[code] || null;

module.exports = {
    SKILLS,
    SKILL_NAME_BY_CODE,
    QUESTION_TYPES,
    getSkillName,
    getQuestionTypeMeta
};
