# PrivateBin encrypted sharing (issue #2042, phase 2)

Add a separate PrivateBin section to the quick-publish panel. Load the selected instance's JSON-LD options, let the user review the current document's Markdown or text, and create a PrivateBin v2 paste encrypted locally. Respect instance format and expiry choices, use an optional password, and keep the upstream confirmation marker on burn-after-reading links.

Each creation produces an independent link. Revocation requires an explicit confirmation and a separate credential which can be copied for later use. Do not persist or log content, passwords, full links, or revocation credentials, and never automatically open or fetch a paste. This is not a blog platform, and has no in-place update, attachment upload or automatic image processing.

Verify protocol interoperability, outgoing request boundaries, revocation and supported option handling in tests. Retain dedicated PrivateBin + SiYuan host verification in the checklist before merge.
