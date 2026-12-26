# SmartScan UX Phases 5 and 6 verification

The changes start from Phase 4 at `b692038`. English remains the default. French and Arabic are available in the web and desktop application settings. The web stores the interface language for the site. The desktop stores it in a separate library setting and uses it in SmartScan’s installed menus and maintenance prompts. Earlier releases can still read the processing preferences record. OCR language selection remains independent.

## Phase 5 · Localization and accessibility

- The shared catalog covers application navigation, editors, capture and batch controls, OCR review, export safeguards and guidance. Developer-facing diagnostic output and the existing offline text manual remain in English. OS-provided menu items follow the OS language.
- Arabic sets the document language and right-to-left direction. Page navigation follows reading direction. Document images, comparison planes and crop coordinates keep their physical orientation. Recognized text and mixed-script filenames retain their own text direction.
- Both editions have a keyboard skip link. The export dialogs retain named controls, focus containment and focus return. The web preview has an accessible image name. Reduced-motion and forced-color settings apply to both frontends. Form boundaries use stronger contrast in both themes.

## Phase 6 · Guidance and release checks

The web’s **How it works** route and desktop **Help** offer the same downloadable synthetic invoice and a short practice workflow for crop review, OCR and searchable PDF export. The web comparison and desktop guide distinguish browser capture and temporary sessions from desktop batch profiles, OCR word review and whole-library backup. No new model, engine or dependency version is required.

| Verification | Scope |
|---|---|
| Accessibility | Automated WCAG 2.0 and 2.1 A/AA rules with axe-core 4.11.1, keyboard checks and browser accessibility roles. Physical assistive-technology testing and participant usability testing remain separate. |
| Web release | Locked build with the existing checksum-pinned OCR packs, offline cache and Chromium, Firefox and WebKit regression checks. The repository publishes the web edition through its separate GitHub Pages workflow. |
| Desktop release | Locked Linux freeze and staging use the existing pinned resources. A clean disconnected Windows installation, OS permissions and signing are separate release gates under the [installer procedure](../INSTALLER_TESTING.md). |

## Verified results

- Both production builds passed on Node 24.22.3, with lint and 25 unit tests. Ruff and 239 Python tests passed on Python 3.12. The backup integrity test passed. The [keyboard audit](keyboard.json) verified file chooser activation from the Import files button, keyboard PDF download and focus return after Escape in both editions. The browser suites covered Arabic interface persistence, focus return, a French sample download, desktop locale persistence, and existing import, scan, batch, offline and export workflows.
- Chromium accessibility checks found zero axe violations across eight sampled states. At 390 px web and 700 px desktop widths, each sampled state fit without horizontal document overflow. The [machine-readable report](accessibility.json) records theme and route in each case name. [Arabic web editor](screenshots/web-ar-dark-editor.png) · [French desktop settings](screenshots/desktop-fr-light-settings.png) · [Arabic desktop guide](screenshots/desktop-ar-dark-guide.png)
- The staged Linux package passed the frozen backend smoke, including English, Arabic, French and mixed OCR and searchable PDF exports. The frozen service defaulted to English and retained Arabic across restart. The portable archive passed its generated checksum verification. Its local SHA-256 was `0b016bffb5b2aa32effee074ddc67fa358c0a61f3a0b61467c24b65f3f7d35a0`. This host’s Electron sandbox could not stand up the packaged window. Browser checks for the desktop edition used the loopback service, and native menu interaction remains unverified here.

## Performance recheck

The [acceptance protocol](../UX_ACCEPTANCE.md) was applied to five warm three-page runs per edition and revision. Each trial imported the same synthetic fixtures, enhanced the first page, ran English OCR and exported a PDF with the expected page count. The table shows median interaction time and peak sampled process-tree RSS, from Phase 4 to Phases 5–6.

| Edition | Import | Enhance | OCR | Export | Peak RSS |
|---|---:|---:|---:|---:|---:|
| Desktop | 1010 → 1081 ms | 650 → 745 ms | 998 → 1043 ms | 982 → 1082 ms | 960 → 962 MiB |
| Web | 129 → 129 ms | 232 → 247 ms | 935 → 976 ms | 345 → 340 ms | 814 → 773 MiB |

Initial desktop enhance and export increases were 14.7% and 10.2%, above the 10% investigation threshold. In a matched five-run desktop recheck, enhance measured 634 → 646 ms (+1.9%) and export measured 1438 → 1459 ms (+1.5%). The initial increases did not repeat. Peak memory stayed within the 15% threshold in both comparisons.

[Phase 4 samples](phase-4-measurements.json) · [Phases 5–6 samples](phase-5-6-measurements.json) · [Desktop baseline recheck](desktop-recheck-phase-4.json) · [Desktop candidate recheck](desktop-recheck-phase-5-6.json)
