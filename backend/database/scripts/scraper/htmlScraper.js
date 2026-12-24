const fs = require("fs");
const path = require("path");
const { validateTestPayload } = require("../validateTestJson");

const BACKEND_ROOT = path.resolve(__dirname, "../../..");

const DEFAULT_SKILL_CONFIG = {
    listening: { duration_minutes: 30, duration_seconds: 1800, content_type: "audio", default_qtype: "multiple_choice" },
    reading: { duration_minutes: 20, duration_seconds: 1200, content_type: "text", default_qtype: "true_false_not_given" },
    writing: { duration_minutes: 60, duration_seconds: 3600, content_type: "text", default_qtype: "task2_essay" },
    speaking: { duration_minutes: 15, duration_seconds: 900, content_type: "text", default_qtype: "part2" }
};

function decodeHtmlEntities(text) {
    return text
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, "\"")
        .replace(/&#39;/gi, "'");
}

function stripTags(html) {
    return decodeHtmlEntities(html.replace(/<[^>]+>/g, " "))
        .replace(/\s+/g, " ")
        .trim();
}

function slugify(input) {
    return String(input || "scraped-test")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "scraped-test";
}

/**
 * Extract title, clean paragraphs, audio URLs, and image URLs from raw HTML.
 */
function extractFromHtml(html, baseUrl = "") {
    const cleaned = html
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, "");

    const titleMatch = cleaned.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || cleaned.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? stripTags(titleMatch[1]) : "Scraped IELTS Practice";

    const paragraphs = [];
    const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
    let match;
    while ((match = pRegex.exec(cleaned)) !== null) {
        const text = stripTags(match[1]);
        if (text.length >= 25) {
            paragraphs.push(text);
        }
    }

    const resolveUrl = (rawUrl) => {
        if (!rawUrl) return null;
        if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) return rawUrl;
        if (baseUrl && baseUrl.startsWith("http")) {
            try {
                return new URL(rawUrl, baseUrl).href;
            } catch {
                return rawUrl;
            }
        }
        return rawUrl;
    };

    const audioUrls = [];
    const audioRegex = /<(?:audio|source)[^>]+src=["']([^"']+)["']/gi;
    while ((match = audioRegex.exec(cleaned)) !== null) {
        const url = resolveUrl(match[1]);
        if (url) audioUrls.push(url);
    }

    const imageUrls = [];
    const imgRegex = /<img[^>]+src=["']([^"']+)["']/gi;
    while ((match = imgRegex.exec(cleaned)) !== null) {
        const url = resolveUrl(match[1]);
        if (url) imageUrls.push(url);
    }

    return { title, paragraphs, audioUrls, imageUrls };
}

/**
 * Download an external audio/image file into backend/uploads/<skill>/ and return its `/uploads/...` path.
 */
async function downloadMediaFile(url, skillFolder, fileBaseName) {
    const res = await fetch(url, {
        headers: { "User-Agent": "IELTS-Practice-Platform-Importer/1.0" },
        signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) {
        throw new Error(`Media download failed (${res.status}) for ${url}`);
    }

    const urlExt = path.extname(new URL(url).pathname).toLowerCase();
    const ext = urlExt || (skillFolder === "listening" ? ".mp3" : ".png");
    const destDir = path.join(BACKEND_ROOT, "uploads", skillFolder);
    fs.mkdirSync(destDir, { recursive: true });

    const filename = `${slugify(fileBaseName)}${ext}`;
    const destPath = path.join(destDir, filename);
    const buffer = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(destPath, buffer);

    return `/uploads/${skillFolder}/${filename}`;
}

/**
 * Build a schema-valid IELTS Practice Platform JSON test template from extracted content.
 */
function normalizeToTestTemplate({
    title,
    skill_code = "reading",
    test_type = "skill_practice",
    passageTitle,
    passageText,
    mediaUrl = null,
    questions = null
}) {
    const cfg = DEFAULT_SKILL_CONFIG[skill_code] || DEFAULT_SKILL_CONFIG.reading;
    const resolvedTitle = title || "Imported IELTS Practice";
    const resolvedPassageTitle = passageTitle || `${resolvedTitle} - Passage`;

    const defaultQuestion =
        skill_code === "writing"
            ? {
                  question_type: "task2_essay",
                  question_number: 1,
                  question_text: passageText || "Write an essay responding to the topic above (minimum 250 words)."
              }
            : skill_code === "speaking"
              ? {
                    question_type: "part2",
                    question_number: 1,
                    question_text: passageText || "Describe a topic in detail. Speak for 1-2 minutes."
                }
              : {
                    question_type: cfg.default_qtype,
                    question_number: 1,
                    question_text: "Sample question extracted from source — update question text and answers before publishing.",
                    options: [
                        { option_key: "TRUE", option_text: "TRUE" },
                        { option_key: "FALSE", option_text: "FALSE" },
                        { option_key: "NOT GIVEN", option_text: "NOT GIVEN" }
                    ],
                    answers: ["TRUE"]
                };

    return {
        title: resolvedTitle,
        description: `Imported ${skill_code} practice test`,
        test_type,
        duration_minutes: cfg.duration_minutes,
        status: "draft",
        sections: [
            {
                skill_code,
                section_order: 1,
                title: `${skill_code.charAt(0).toUpperCase() + skill_code.slice(1)} Section`,
                instructions: "Complete all questions in this section.",
                duration_seconds: cfg.duration_seconds,
                passages: [
                    {
                        title: resolvedPassageTitle,
                        content_type: mediaUrl && skill_code === "listening" ? "audio" : mediaUrl && skill_code === "writing" ? "image" : cfg.content_type,
                        content_text: passageText || null,
                        media_url: mediaUrl || null,
                        transcript: null
                    }
                ],
                question_groups: [
                    {
                        passage_title: resolvedPassageTitle,
                        title: "Part 1",
                        instructions: "Answer the questions below.",
                        group_order: 1,
                        questions: Array.isArray(questions) && questions.length > 0 ? questions : [defaultQuestion]
                    }
                ]
            }
        ]
    };
}

function parseArgs(argv) {
    const args = { source: null, skill: "reading", out: null, downloadMedia: false };
    for (let i = 0; i < argv.length; i++) {
        const token = argv[i];
        if (token === "--skill" && argv[i + 1]) {
            args.skill = argv[++i];
        } else if (token === "--out" && argv[i + 1]) {
            args.out = argv[++i];
        } else if (token === "--download-media") {
            args.downloadMedia = true;
        } else if (!token.startsWith("--") && !args.source) {
            args.source = token;
        }
    }
    return args;
}

async function runCli() {
    const args = parseArgs(process.argv.slice(2));
    if (!args.source) {
        console.error(
            "Usage: node database/scripts/scraper/htmlScraper.js <url_or_html_file> [--skill reading|listening|writing|speaking] [--out path.json] [--download-media]"
        );
        process.exit(1);
    }

    let html;
    let baseUrl = "";
    if (args.source.startsWith("http://") || args.source.startsWith("https://")) {
        baseUrl = args.source;
        const res = await fetch(args.source, {
            headers: { "User-Agent": "IELTS-Practice-Platform-Importer/1.0" },
            signal: AbortSignal.timeout(15000)
        });
        if (!res.ok) {
            throw new Error(`Failed to fetch ${args.source}: HTTP ${res.status}`);
        }
        html = await res.text();
    } else {
        const filePath = path.resolve(process.cwd(), args.source);
        html = fs.readFileSync(filePath, "utf8");
    }

    const extracted = extractFromHtml(html, baseUrl);
    let mediaUrl = null;
    if (args.downloadMedia) {
        if (args.skill === "listening" && extracted.audioUrls[0]) {
            mediaUrl = await downloadMediaFile(extracted.audioUrls[0], "listening", extracted.title);
        } else if (args.skill === "writing" && extracted.imageUrls[0]) {
            mediaUrl = await downloadMediaFile(extracted.imageUrls[0], "writing", extracted.title);
        }
    }

    const template = normalizeToTestTemplate({
        title: extracted.title,
        skill_code: args.skill,
        passageText: extracted.paragraphs.join("\n\n"),
        mediaUrl
    });

    const errors = validateTestPayload(template, { checkMediaFiles: args.downloadMedia });
    if (errors.length > 0) {
        throw new Error(`Generated template failed validation:\n - ${errors.join("\n - ")}`);
    }

    const outPath = args.out
        ? path.resolve(process.cwd(), args.out)
        : path.resolve(__dirname, `../../seeds/tests/${slugify(extracted.title)}.json`);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(template, null, 2), "utf8");
    console.log(`Saved normalized test JSON to ${outPath}`);
}

if (require.main === module) {
    runCli().catch((err) => {
        console.error("Scraper error:", err.message);
        process.exit(1);
    });
}

module.exports = {
    extractFromHtml,
    downloadMediaFile,
    normalizeToTestTemplate
};
