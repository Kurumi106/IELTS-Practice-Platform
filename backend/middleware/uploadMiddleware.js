const fs = require("fs");
const path = require("path");
const multer = require("multer");

const SPEAKING_UPLOAD_DIR = path.resolve(__dirname, "../uploads/speaking");

const ALLOWED_AUDIO_MIMES = new Set([
    "audio/webm",
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/mpeg",
    "audio/mp3",
    "audio/ogg",
    "audio/mp4",
    "audio/aac"
]);

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        fs.mkdirSync(SPEAKING_UPLOAD_DIR, { recursive: true });
        cb(null, SPEAKING_UPLOAD_DIR);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname || "").toLowerCase() || ".webm";
        const safeExt = /^[a-z0-9.]+$/.test(ext) ? ext : ".webm";
        const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
        cb(null, `speaking-${unique}${safeExt}`);
    }
});

const upload = multer({
    storage,
    limits: {
        fileSize: 15 * 1024 * 1024 // 15 MB
    },
    fileFilter: (req, file, cb) => {
        if (!ALLOWED_AUDIO_MIMES.has(file.mimetype)) {
            const err = new Error(
                "Invalid audio format. Allowed: webm, wav, mp3/mpeg, ogg, mp4, aac"
            );
            err.statusCode = 400;
            return cb(err);
        }
        cb(null, true);
    }
});

const handleSpeakingAudioUpload = (req, res, next) => {
    upload.single("audio")(req, res, (err) => {
        if (!err) return next();

        if (err instanceof multer.MulterError) {
            const message =
                err.code === "LIMIT_FILE_SIZE"
                    ? "Audio file exceeds maximum size of 15 MB"
                    : err.message;
            return res.status(400).json({ status: "error", message });
        }

        return res.status(err.statusCode || 400).json({
            status: "error",
            message: err.message || "Audio upload failed"
        });
    });
};

module.exports = {
    handleSpeakingAudioUpload,
    SPEAKING_UPLOAD_DIR
};
