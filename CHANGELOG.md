# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-08

### Added

- First version of the SkyBell integration, created from the Gladys JavaScript template.
- SkyBell cloud connection with the email and password of the SkyBell account, refreshed every 30 s by default (15 s to 300 s), with a "Test the connection" button.
- One device per doorbell: ring, motion, last snapshot (camera), ring light (on/off, brightness, color), outdoor chime level, do not disturb, outdoor chime muted and motion detection; cloud / unreachable badge.
- Scene triggers: doorbell pressed, motion at the door, doorbell online or offline.
- Scene actions: refresh the doorbells, update the doorbell snapshot, set the outdoor chime.
- "SkyBell doorbell" dashboard widget: last snapshot, connection, last ring and motion, Wi-Fi, chime and do not disturb, with refresh, snapshot and do-not-disturb buttons.
- Manifest, widget and messages in English, French, German and Spanish; user documentation in the four languages; cover image drawn for SkyBell.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).

### Removed

- The example code of the template (demo devices, Open-Meteo weather driver, demo scene trigger, action and widget).

[Unreleased]: https://github.com/prohand/gladys-skybell/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-skybell/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-skybell/releases/tag/v1.1.0
