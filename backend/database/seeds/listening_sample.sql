START TRANSACTION;

-- 1. Đảm bảo có test 'IELTS Listening Practice 01'
INSERT INTO tests (title, description, test_type, duration_minutes, status)
SELECT
    'IELTS Listening Practice 01',
    'Listening skill practice test',
    'skill_practice',
    30,
    'published'
WHERE NOT EXISTS (
    SELECT 1 FROM tests WHERE title = 'IELTS Listening Practice 01'
);

SET @listening_test_id = (
    SELECT id FROM tests WHERE title = 'IELTS Listening Practice 01' LIMIT 1
);

SET @listening_skill_id = (
    SELECT id FROM skills WHERE code = 'listening' LIMIT 1
);

-- 2. Tạo Test Section cho Listening Practice 01
INSERT INTO test_sections (
    test_id,
    skill_id,
    section_order,
    title,
    instructions,
    duration_seconds
)
SELECT
    @listening_test_id,
    @listening_skill_id,
    1,
    'Listening Practice - Section 1',
    'Listen to the recordings and answer Questions 1-10.',
    1800
WHERE NOT EXISTS (
    SELECT 1 FROM test_sections
    WHERE test_id = @listening_test_id
      AND skill_id = @listening_skill_id
      AND section_order = 1
);

SET @listening_section_id = (
    SELECT id FROM test_sections
    WHERE test_id = @listening_test_id
      AND skill_id = @listening_skill_id
      AND section_order = 1
    LIMIT 1
);

-- 3. Tạo Passage Audio mẫu
INSERT INTO passages (
    section_id,
    title,
    content_type,
    content_text,
    media_url,
    transcript,
    duration_seconds
)
SELECT
    @listening_section_id,
    'Sports Club Membership Enquiry',
    'audio',
    NULL,
    '/uploads/listening/sports-club-membership.wav',
    'Receptionist: Hello, Riverside Sports Club. How can I help you today?
Customer: Hi, I would like to sign up for an evening gym membership.
Receptionist: Certainly. Could I take your full name and postcode first?
Customer: Sure, my name is Daniel Carter, and my postcode is SW4 8LP.
Receptionist: Thank you, Mr Carter. Our standard evening plan costs 45 pounds per month, and it includes free access to the swimming pool and fitness classes. Would you prefer to start on Monday or Wednesday?
Customer: Monday would be great. Also, is parking available?
Receptionist: Yes, members get two hours of free parking in the underground car park.',
    120
WHERE NOT EXISTS (
    SELECT 1 FROM passages
    WHERE section_id = @listening_section_id
      AND title = 'Sports Club Membership Enquiry'
);

SET @listening_passage_id = (
    SELECT id FROM passages
    WHERE section_id = @listening_section_id
      AND title = 'Sports Club Membership Enquiry'
    LIMIT 1
);

SET @qt_form = (
    SELECT id FROM question_types
    WHERE skill_id = @listening_skill_id AND code = 'form_completion'
    LIMIT 1
);

SET @qt_mc = (
    SELECT id FROM question_types
    WHERE skill_id = @listening_skill_id AND code = 'multiple_choice'
    LIMIT 1
);

-- 4. Group 1: Form Completion (Questions 1-3)
INSERT INTO question_groups (
    section_id, passage_id, title, instructions, group_order
)
SELECT
    @listening_section_id,
    @listening_passage_id,
    'Questions 1-3: Membership Form',
    'Complete the form below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.',
    1
WHERE NOT EXISTS (
    SELECT 1 FROM question_groups
    WHERE section_id = @listening_section_id
      AND title = 'Questions 1-3: Membership Form'
);

SET @lg1_id = (
    SELECT id FROM question_groups
    WHERE section_id = @listening_section_id
      AND title = 'Questions 1-3: Membership Form'
    LIMIT 1
);

INSERT INTO questions (group_id, question_type_id, question_number, prompt, max_score)
SELECT @lg1_id, @qt_form, 1, 'Applicant surname: ______', 1.00
WHERE NOT EXISTS (SELECT 1 FROM questions WHERE group_id = @lg1_id AND question_number = 1);

INSERT INTO questions (group_id, question_type_id, question_number, prompt, max_score)
SELECT @lg1_id, @qt_form, 2, 'Postcode: ______', 1.00
WHERE NOT EXISTS (SELECT 1 FROM questions WHERE group_id = @lg1_id AND question_number = 2);

INSERT INTO questions (group_id, question_type_id, question_number, prompt, max_score)
SELECT @lg1_id, @qt_form, 3, 'Monthly fee: £______', 1.00
WHERE NOT EXISTS (SELECT 1 FROM questions WHERE group_id = @lg1_id AND question_number = 3);

INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive)
SELECT q.id, 'Carter', 1, 0 FROM questions q
WHERE q.group_id = @lg1_id AND q.question_number = 1
  AND NOT EXISTS (SELECT 1 FROM question_answers a WHERE a.question_id = q.id AND a.answer_text = 'Carter');

INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive)
SELECT q.id, 'SW4 8LP', 1, 0 FROM questions q
WHERE q.group_id = @lg1_id AND q.question_number = 2
  AND NOT EXISTS (SELECT 1 FROM question_answers a WHERE a.question_id = q.id AND a.answer_text = 'SW4 8LP');

INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive)
SELECT q.id, '45', 1, 0 FROM questions q
WHERE q.group_id = @lg1_id AND q.question_number = 3
  AND NOT EXISTS (SELECT 1 FROM question_answers a WHERE a.question_id = q.id AND a.answer_text = '45');

-- 5. Group 2: Multiple Choice (Questions 4-5)
INSERT INTO question_groups (
    section_id, passage_id, title, instructions, group_order
)
SELECT
    @listening_section_id,
    @listening_passage_id,
    'Questions 4-5: Membership Details',
    'Choose the correct letter, A, B, or C.',
    2
WHERE NOT EXISTS (
    SELECT 1 FROM question_groups
    WHERE section_id = @listening_section_id
      AND title = 'Questions 4-5: Membership Details'
);

SET @lg2_id = (
    SELECT id FROM question_groups
    WHERE section_id = @listening_section_id
      AND title = 'Questions 4-5: Membership Details'
    LIMIT 1
);

INSERT INTO questions (group_id, question_type_id, question_number, prompt, max_score)
SELECT @lg2_id, @qt_mc, 4, 'When does the customer want his membership to start?', 1.00
WHERE NOT EXISTS (SELECT 1 FROM questions WHERE group_id = @lg2_id AND question_number = 4);

INSERT INTO questions (group_id, question_type_id, question_number, prompt, max_score)
SELECT @lg2_id, @qt_mc, 5, 'How long can members park for free in the underground car park?', 1.00
WHERE NOT EXISTS (SELECT 1 FROM questions WHERE group_id = @lg2_id AND question_number = 5);

INSERT INTO question_options (question_id, option_key, option_text, sort_order)
SELECT q.id, opt.k, opt.t, opt.s
FROM questions q
JOIN (
    SELECT 'A' AS k, 'Monday' AS t, 1 AS s
    UNION ALL SELECT 'B', 'Wednesday', 2
    UNION ALL SELECT 'C', 'Friday', 3
) opt
WHERE q.group_id = @lg2_id AND q.question_number = 4
  AND NOT EXISTS (SELECT 1 FROM question_options qo WHERE qo.question_id = q.id AND qo.option_key = opt.k);

INSERT INTO question_options (question_id, option_key, option_text, sort_order)
SELECT q.id, opt.k, opt.t, opt.s
FROM questions q
JOIN (
    SELECT 'A' AS k, 'One hour' AS t, 1 AS s
    UNION ALL SELECT 'B', 'Two hours', 2
    UNION ALL SELECT 'C', 'Three hours', 3
) opt
WHERE q.group_id = @lg2_id AND q.question_number = 5
  AND NOT EXISTS (SELECT 1 FROM question_options qo WHERE qo.question_id = q.id AND qo.option_key = opt.k);

INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive)
SELECT q.id, 'A', 1, 0 FROM questions q
WHERE q.group_id = @lg2_id AND q.question_number = 4
  AND NOT EXISTS (SELECT 1 FROM question_answers a WHERE a.question_id = q.id AND a.answer_text = 'A');

INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive)
SELECT q.id, 'B', 1, 0 FROM questions q
WHERE q.group_id = @lg2_id AND q.question_number = 5
  AND NOT EXISTS (SELECT 1 FROM question_answers a WHERE a.question_id = q.id AND a.answer_text = 'B');

-- 6. Passage 2: Museum Volunteer Briefing (Questions 6-10)
INSERT INTO passages (
    section_id,
    title,
    content_type,
    content_text,
    media_url,
    transcript,
    duration_seconds
)
SELECT
    @listening_section_id,
    'City History Museum Volunteer Briefing',
    'audio',
    NULL,
    '/uploads/listening/museum-briefing-practice.wav',
    'Coordinator: Welcome to the City History Museum volunteer briefing. All weekend volunteers should arrive at the East Gate by 8:45 AM to collect their security badges. Lunch vouchers are provided for shifts longer than five hours, and the staff lounge is located on the second floor next to the photography gallery. Please note that flash photography is strictly prohibited inside the medieval manuscripts room.',
    90
WHERE NOT EXISTS (
    SELECT 1 FROM passages
    WHERE section_id = @listening_section_id
      AND title = 'City History Museum Volunteer Briefing'
);

SET @listening_passage2_id = (
    SELECT id FROM passages
    WHERE section_id = @listening_section_id
      AND title = 'City History Museum Volunteer Briefing'
    LIMIT 1
);

SET @qt_note = (
    SELECT id FROM question_types
    WHERE skill_id = @listening_skill_id AND code = 'note_completion'
    LIMIT 1
);

SET @qt_short = (
    SELECT id FROM question_types
    WHERE skill_id = @listening_skill_id AND code = 'short_answer'
    LIMIT 1
);

INSERT INTO question_groups (
    section_id, passage_id, title, instructions, group_order
)
SELECT
    @listening_section_id,
    @listening_passage2_id,
    'Questions 6-10: Museum Volunteer Notes',
    'Complete the notes below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.',
    3
WHERE NOT EXISTS (
    SELECT 1 FROM question_groups
    WHERE section_id = @listening_section_id
      AND title = 'Questions 6-10: Museum Volunteer Notes'
);

SET @lg3_id = (
    SELECT id FROM question_groups
    WHERE section_id = @listening_section_id
      AND title = 'Questions 6-10: Museum Volunteer Notes'
    LIMIT 1
);

INSERT INTO questions (group_id, question_type_id, question_number, prompt, max_score)
SELECT @lg3_id, @qt_note, 6, 'Weekend volunteers must arrive at the ______ Gate.', 1.00
WHERE NOT EXISTS (SELECT 1 FROM questions WHERE group_id = @lg3_id AND question_number = 6);

INSERT INTO questions (group_id, question_type_id, question_number, prompt, max_score)
SELECT @lg3_id, @qt_note, 7, 'Arrival time to collect security badges: ______ AM.', 1.00
WHERE NOT EXISTS (SELECT 1 FROM questions WHERE group_id = @lg3_id AND question_number = 7);

INSERT INTO questions (group_id, question_type_id, question_number, prompt, max_score)
SELECT @lg3_id, @qt_note, 8, 'Lunch vouchers are given for shifts over ______ hours.', 1.00
WHERE NOT EXISTS (SELECT 1 FROM questions WHERE group_id = @lg3_id AND question_number = 8);

INSERT INTO questions (group_id, question_type_id, question_number, prompt, max_score)
SELECT @lg3_id, @qt_short, 9, 'Which gallery is next to the staff lounge?', 1.00
WHERE NOT EXISTS (SELECT 1 FROM questions WHERE group_id = @lg3_id AND question_number = 9);

INSERT INTO questions (group_id, question_type_id, question_number, prompt, max_score)
SELECT @lg3_id, @qt_short, 10, 'Where is flash photography strictly prohibited?', 1.00
WHERE NOT EXISTS (SELECT 1 FROM questions WHERE group_id = @lg3_id AND question_number = 10);

INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive)
SELECT q.id, 'East', 1, 0 FROM questions q
WHERE q.group_id = @lg3_id AND q.question_number = 6
  AND NOT EXISTS (SELECT 1 FROM question_answers a WHERE a.question_id = q.id AND a.answer_text = 'East');

INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive)
SELECT q.id, '8:45', 1, 0 FROM questions q
WHERE q.group_id = @lg3_id AND q.question_number = 7
  AND NOT EXISTS (SELECT 1 FROM question_answers a WHERE a.question_id = q.id AND a.answer_text = '8:45');

INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive)
SELECT q.id, '5', 1, 0 FROM questions q
WHERE q.group_id = @lg3_id AND q.question_number = 8
  AND NOT EXISTS (SELECT 1 FROM question_answers a WHERE a.question_id = q.id AND a.answer_text = '5');

INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive)
SELECT q.id, 'photography gallery', 1, 0 FROM questions q
WHERE q.group_id = @lg3_id AND q.question_number = 9
  AND NOT EXISTS (SELECT 1 FROM question_answers a WHERE a.question_id = q.id AND a.answer_text = 'photography gallery');

INSERT INTO question_answers (question_id, answer_text, is_primary, case_sensitive)
SELECT q.id, 'medieval manuscripts room', 1, 0 FROM questions q
WHERE q.group_id = @lg3_id AND q.question_number = 10
  AND NOT EXISTS (SELECT 1 FROM question_answers a WHERE a.question_id = q.id AND a.answer_text = 'medieval manuscripts room');

COMMIT;
