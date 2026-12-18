# @walletconnect/core

Core for WalletConnect Protocol

## Telemetry

`telemetryEnabled` defaults to true.

`false` stops Core from storing trace and error events. The next start clears events that were saved and not sent.

`eventClient.init()` still sends one `INIT` event to `https://pulse.walletconnect.org/batch` when telemetry is off. The JSON body includes:

- `client_id`, the relay client id
- `user_agent`
- `domain`, from app metadata `url`
- `sdk_name` and `sdk_version`, when `init({ sdk })` is called with both set

The query string carries `projectId`, `st=events_sdk`, and `sv=js-<version>`. An empty domain adds `sp=desktop`.

## License

WalletConnect Community License
