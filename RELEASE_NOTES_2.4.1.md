# ZYLO 2.4.1

## Navigation and extensions

- Bottom navigation now uses Home, Search, Download, and Your Library.
- Profile and Settings actions are available from the Home header.
- Added an authorized Stremio-compatible addon manifest template and setup guide.
- Preserved parallel addon fetching, refresh, enable/disable, ordering, subtitles, and stream metadata handling.

## Verification

- `git diff --check` passes.
- The addon manifest template parses as valid JSON.
- Release build is generated from version code 241 / version name 2.4.1.

Only media sources that the user owns or is licensed to distribute should be configured as addons.
