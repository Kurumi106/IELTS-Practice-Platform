CREATE DATABASE IF NOT EXISTS ielts_platform
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE ielts_platform;

-- 1. Người dùng & phân quyền
CREATE TABLE IF NOT EXISTS users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    role ENUM('admin', 'teacher', 'student') NOT NULL DEFAULT 'student',
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(100),
    avatar_url VARCHAR(500),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 2. Đề thi
CREATE TABLE IF NOT EXISTS tests (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    test_type ENUM('full', 'skill_practice') NOT NULL DEFAULT 'full',
    duration_minutes SMALLINT UNSIGNED,
    status ENUM('draft', 'published', 'archived') NOT NULL DEFAULT 'draft',
    created_by BIGINT UNSIGNED,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_tests_users
        FOREIGN KEY (created_by)
        REFERENCES users(id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,

    INDEX idx_tests_status_type_created (status, test_type, created_at, id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 3. Các phần thi (Listening / Reading / Writing / Speaking)
CREATE TABLE IF NOT EXISTS test_sections (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    test_id BIGINT UNSIGNED NOT NULL,
    skill ENUM('listening', 'reading', 'writing', 'speaking') NOT NULL,
    section_order TINYINT UNSIGNED NOT NULL,
    title VARCHAR(255) NOT NULL,
    instructions TEXT,
    duration_seconds INT UNSIGNED,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_sections_tests
        FOREIGN KEY (test_id)
        REFERENCES tests(id)
        ON UPDATE CASCADE
        ON DELETE CASCADE,

    UNIQUE KEY unique_test_section (test_id, skill, section_order),
    INDEX idx_sections_test_order (test_id, section_order)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 4. Ngữ liệu đề bài (bài đọc, audio, ảnh biểu đồ, Cue Card)
CREATE TABLE IF NOT EXISTS passages (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    section_id BIGINT UNSIGNED NOT NULL,
    title VARCHAR(255),
    content_type ENUM('text', 'audio', 'image', 'mixed') NOT NULL DEFAULT 'text',
    content_text LONGTEXT,
    media_url VARCHAR(1000),
    transcript LONGTEXT,
    duration_seconds INT UNSIGNED,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_passages_sections
        FOREIGN KEY (section_id)
        REFERENCES test_sections(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    INDEX idx_passages_section_title (section_id, title)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 5. Nhóm câu hỏi
CREATE TABLE IF NOT EXISTS question_groups (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    section_id BIGINT UNSIGNED NOT NULL,
    passage_id BIGINT UNSIGNED,
    title VARCHAR(255),
    instructions TEXT,
    group_order SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_groups_sections
        FOREIGN KEY (section_id)
        REFERENCES test_sections(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    CONSTRAINT fk_groups_passages
        FOREIGN KEY (passage_id)
        REFERENCES passages(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,

    INDEX idx_groups_section_order (section_id, group_order),
    INDEX idx_groups_section_title (section_id, title)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 6. Câu hỏi
CREATE TABLE IF NOT EXISTS questions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    group_id BIGINT UNSIGNED NOT NULL,
    question_type VARCHAR(80) NOT NULL,
    response_mode ENUM('choice', 'text', 'essay', 'spoken') NOT NULL DEFAULT 'text',
    grading_mode ENUM('automatic', 'manual', 'assisted') NOT NULL DEFAULT 'automatic',
    question_number SMALLINT UNSIGNED NOT NULL,
    question_text TEXT NOT NULL,
    max_score DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    extra_data JSON,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_questions_groups
        FOREIGN KEY (group_id)
        REFERENCES question_groups(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    UNIQUE KEY unique_group_question (group_id, question_number)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 7. Lựa chọn đáp án (cho trắc nghiệm / matching)
CREATE TABLE IF NOT EXISTS question_options (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    group_id BIGINT UNSIGNED NULL,
    question_id BIGINT UNSIGNED NULL,
    option_key VARCHAR(20) NOT NULL,
    option_text TEXT NOT NULL,
    media_url VARCHAR(1000),
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 1,

    CONSTRAINT fk_options_groups
        FOREIGN KEY (group_id)
        REFERENCES question_groups(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    CONSTRAINT fk_options_questions
        FOREIGN KEY (question_id)
        REFERENCES questions(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    UNIQUE KEY unique_group_option (group_id, option_key),
    UNIQUE KEY unique_question_option (question_id, option_key)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 8. Đáp án đúng (cho câu chấm tự động Listening / Reading)
CREATE TABLE IF NOT EXISTS question_answers (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    question_id BIGINT UNSIGNED NOT NULL,
    answer_text VARCHAR(1000) NOT NULL,
    is_primary BOOLEAN NOT NULL DEFAULT TRUE,
    case_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_answers_questions
        FOREIGN KEY (question_id)
        REFERENCES questions(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    INDEX idx_answers_question_primary (question_id, is_primary)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 9. Lượt làm bài của học viên
CREATE TABLE IF NOT EXISTS test_attempts (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    test_id BIGINT UNSIGNED NOT NULL,
    status ENUM('in_progress', 'submitted', 'timed_out', 'abandoned')
        NOT NULL DEFAULT 'in_progress',
    started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    submitted_at DATETIME NULL,
    expires_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_attempts_users
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_attempts_tests
        FOREIGN KEY (test_id)
        REFERENCES tests(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    INDEX idx_attempts_user_created (user_id, created_at, id),
    INDEX idx_attempts_user_status (user_id, status),
    INDEX idx_attempts_test (test_id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 10. Câu trả lời trắc nghiệm / điền từ (Listening & Reading)
CREATE TABLE IF NOT EXISTS user_answers (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    attempt_id BIGINT UNSIGNED NOT NULL,
    question_id BIGINT UNSIGNED NOT NULL,
    selected_option_id BIGINT UNSIGNED NULL,
    answer_text TEXT NULL,
    response_data JSON NULL,
    is_correct BOOLEAN NULL,
    score_awarded DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    answered_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_user_answers_attempts
        FOREIGN KEY (attempt_id)
        REFERENCES test_attempts(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    CONSTRAINT fk_user_answers_questions
        FOREIGN KEY (question_id)
        REFERENCES questions(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_user_answers_options
        FOREIGN KEY (selected_option_id)
        REFERENCES question_options(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,

    UNIQUE KEY unique_attempt_question (attempt_id, question_id),
    INDEX idx_user_answers_question (question_id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 11. Điểm tổng hợp theo từng kỹ năng của lượt thi
CREATE TABLE IF NOT EXISTS attempt_scores (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    attempt_id BIGINT UNSIGNED NOT NULL,
    skill ENUM('listening', 'reading', 'writing', 'speaking') NOT NULL,
    raw_score DECIMAL(6,2) NULL,
    max_score DECIMAL(6,2) NULL,
    band_score DECIMAL(2,1) NULL,
    grading_status ENUM('pending', 'in_progress', 'completed')
        NOT NULL DEFAULT 'pending',
    feedback TEXT NULL,
    graded_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_scores_attempts
        FOREIGN KEY (attempt_id)
        REFERENCES test_attempts(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    UNIQUE KEY unique_attempt_skill (attempt_id, skill)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;

-- 12. Bài nộp Writing / Speaking & nhận xét chấm bài (gộp 1-1)
CREATE TABLE IF NOT EXISTS submissions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    attempt_id BIGINT UNSIGNED NOT NULL,
    question_id BIGINT UNSIGNED NOT NULL,
    submission_type ENUM('writing', 'speaking') NOT NULL,
    response_text LONGTEXT NULL,
    word_count INT UNSIGNED NOT NULL DEFAULT 0,
    audio_url VARCHAR(1000) NULL,
    transcript LONGTEXT NULL,
    duration_seconds INT UNSIGNED NULL,
    status ENUM('draft', 'submitted', 'under_review', 'reviewed')
        NOT NULL DEFAULT 'draft',
    submitted_at DATETIME NULL,
    reviewer_id BIGINT UNSIGNED NULL,
    overall_band DECIMAL(2,1) NULL,
    criterion_scores JSON NULL,
    comments TEXT NULL,
    reviewed_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_submissions_attempts
        FOREIGN KEY (attempt_id)
        REFERENCES test_attempts(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    CONSTRAINT fk_submissions_questions
        FOREIGN KEY (question_id)
        REFERENCES questions(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_submissions_reviewer
        FOREIGN KEY (reviewer_id)
        REFERENCES users(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,

    UNIQUE KEY unique_attempt_question_submission (attempt_id, question_id),
    INDEX idx_submissions_type_status_submitted (submission_type, status, submitted_at)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci;