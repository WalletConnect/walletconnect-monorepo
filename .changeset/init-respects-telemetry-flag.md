---
"@walletconnect/core": patch
---

`telemetryEnabled: false` now also stops the `INIT` event, so no events are sent when telemetry is disabled.
