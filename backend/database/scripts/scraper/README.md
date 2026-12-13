# Test Bank Scraper & Batch Importer Toolkit

## 1. Scrape & Normalize HTML to Test JSON
Extract content from a public HTML page or local `.html` file into the platform's JSON schema (`status: "draft"` so you can review questions/answers before publishing):

```powershell
cd f:\IELTS-Practice-Platform\backend
node database/scripts/scraper/htmlScraper.js "https://example.com/ielts-reading" --skill reading --out database/seeds/tests/my_reading.json
```

Add `--download-media` for Listening (`<audio>`) or Writing (`<img>`) pages to save media files directly into `backend/uploads/`.

## 2. Validate JSON Files Before Import
Check schema structure, `question_type` values, duplicate question numbers, and `/uploads/...` media file existence:

```powershell
npm run seed:validate
```

## 3. Batch Import All Seed Tests (Idempotent)
Import `ielts_test_01_full.json` and every `*.json` file inside `database/seeds/tests/`:

```powershell
npm run seed
```

Or import only `database/seeds/tests/`:

```powershell
npm run seed:batch
```
