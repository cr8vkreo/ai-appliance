# Security Policy

## Supported versions

Only the latest release of the AI Appliance receives security fixes. Please update before reporting an issue.

## Reporting a vulnerability

**Please do not open a public issue for a security vulnerability.**

Report it privately through GitHub:

1. Go to the [Security tab](https://github.com/cr8vkreo/ai-appliance/security) of this repository.
2. Click **Report a vulnerability**.

This creates a private advisory that only the maintainers can see until a fix is available.

Please include the version you tested (Settings → Updates), the host operating system, the affected part (web app, installer, updater, an optional app) and the steps to reproduce.

## Design notes

The appliance has no login and is meant for a trusted local network. Exposing it directly to the internet is not supported. Reports that depend only on someone already having network access to port 8080 are expected behaviour, not vulnerabilities.

Issues in Project NOMAD itself can also be reported to its maintainers at https://github.com/Crosstalk-Solutions/project-nomad/security.
