# Security

Security reports can be filed privately through GitHub's security advisory feature for `yhay81/gakko-code`.

- The telemetry endpoint accepts same-origin JSON POST requests only and size-limits request bodies.
- Telemetry event names are allowlisted; queries, prefectures, school types, codes, names, addresses, and saved records are absent from its schema.
- Official school data is a static asset with no runtime upstream dependency.
- Search, filter, and saved-list state remain in the browser; the saved list is bounded to eight public records.
- DOM additions use `textContent`; no public-data value is interpreted as markup or code.
- Content Security Policy blocks third-party scripts, framing, geolocation, payment, and unnecessary browser capabilities.
