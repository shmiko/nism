-- Removes ISO wording from glossary terms that were seeded into the database before it was
-- removed from the code. Only rows that still start like the seeded text are changed, so
-- terms rewritten since are left alone. Safe to run more than once.
--
-- Run in phpMyAdmin (SQL tab, with the NISM database selected). No restart is needed.
-- Until it is run, those glossary terms keep the old wording.

UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27002:2022 control 8.2.'
 WHERE id = 'PAM' AND sample_context LIKE 'ISO 27002 Control 8.2%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27001:2022 clause 6.1.3.'
 WHERE id = 'SOA' AND sample_context LIKE 'ISO 27001 Clause 6.1.3%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27002:2022 controls 8.15 and 8.16.'
 WHERE id = 'SIEM' AND sample_context LIKE 'ISO 27002 Control 8.15 & 8.16%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27002:2022 control 5.30.'
 WHERE id = 'RTO' AND sample_context LIKE 'ISO 27002 Control 5.30%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27002:2022 control 5.7.'
 WHERE id = 'CTI' AND sample_context LIKE 'ISO 27002 Control 5.7%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27002:2022 control 5.34; Privacy Act 1988.'
 WHERE id = 'PII' AND sample_context LIKE 'ISO 27002 Control 5.34%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27002:2022 control 8.12.'
 WHERE id = 'DLP' AND sample_context LIKE 'ISO 27002 Control 8.12%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27002:2022 control 8.28.'
 WHERE id = 'SAST' AND sample_context LIKE 'ISO 27002 Control 8.28%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27002:2022 control 8.29.'
 WHERE id = 'DAST' AND sample_context LIKE 'ISO 27002 Control 8.29%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27002:2022 control 5.21; US Executive Order 14028.'
 WHERE id = 'SBOM' AND sample_context LIKE 'ISO 27002 Control 5.21%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27001:2022 clause 9.1.'
 WHERE id = 'KPI' AND sample_context LIKE 'ISO 27001 Clause 9.1%';
UPDATE grc_glossary_terms SET sample_context = 'ISO/IEC 27001:2022 clause 4.4.'
 WHERE id = 'ISMS' AND sample_context LIKE 'Clause 4.4%';
UPDATE grc_glossary_terms SET definition = 'A management system for handling personal information responsibly, often run alongside an ISO/IEC 27001 ISMS. ISO/IEC 27701 is the related standard.'
 WHERE id = 'PIMS' AND definition LIKE 'An extension to an ISO/IEC 27001 ISMS%';
