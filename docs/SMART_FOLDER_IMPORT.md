# Importing study folders

Use **Upload → Upload a folder** in your personal library or the class upload dialog. Pick a directory, or choose multiple files on a device without a folder picker. A folder can contain both slides and past questions. For the clearest matches, keep a subject, block and optional sub-block in the path.

| Example file | Suggested location | Type |
| --- | --- | --- |
| Semester 1/Anatomy/Upper limb/Hand/Slides/Palmar spaces.pdf | Anatomy → Upper limb → Hand | Slides |
| Past Questions/Anatomy/Upper limb/2025.pdf | Anatomy → Upper limb | Past questions |
| Anatomy/Past Questions/2024.pdf | Anatomy | Past questions |

## Review and save

- The preview shows each file's type, location, any proposed new sections, and files that need review. Select **Edit** or **Review** to correct a match. You can apply the same location to files of that type in the same directory.
- Only the owner can see a personal import. An authorised class uploader can file documents under existing sections. Creating missing class sections requires curriculum management access. Class slides need a block. Past questions may sit at subject, block or sub-block level.
- Each PDF, PPT, PPTX or DOCX must be non-empty and at most 100 MB. Unsupported, hidden and temporary files are skipped. Content hashes detect exact duplicates within the selection and destination, even with a different filename. Earlier files without a known hash may be offered again.
- **Use AI to help sort files** can be switched off before picking files. With it enabled, Emby may use relative paths, a short text sample from the first two pages of a PDF, PPTX or DOCX, or a small preview of the first page of a scanned PDF. Older PPTs use their names and folder structure before import. No original is stored or shared with classmates until confirmation. The usual reading and indexing pipeline handles originals after import.
- Keep the tab open. You can continue studying elsewhere in Emby during an import. After a refresh or closed tab, choose the folder again to skip saved files. If only some files fail, retry those files from the summary. Saving a file and completing its AI processing are separate steps.

## Release and verification

Apply curriculum migration `0037_folder_import_digests` with the normal backend release. It copies available source hashes from previous indexing reports. It does not download or modify original files. The frontend checks the profile's `folder_import` capability before reading a selection. Older servers keep the individual upload paths available.

The preview endpoint accepts up to 12 entries and two scan thumbnails per request. It uses the authenticated user's personal curriculum or the active class. Clearing the review screen creates no records. Uploads send two files at a time through the existing personal and class APIs. The server checks identity, upload permission, file bytes, section ancestry and duplicates again. A failed database write rolls back new sections with the file. A successful original goes through the same worker as an individual upload.

Run the Django tests in `curriculum.tests.test_smart_folder` using `tests.integration_settings`. Run the Playwright tests matching `smart folder` in `tests/browser/content.spec.ts`. Tests use isolated storage, provider and API fixtures. For a staging smoke test, import a mixed folder, check the reading and practice views after indexing, and repeat the import from a second account to confirm separation.
