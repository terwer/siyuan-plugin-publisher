# WriteFreely platform integration (issue #2042, phase 1)

## Scope

Add a self-hosted WriteFreely account with an instance URL, access token and explicit blog selection. Reuse Markdown and PicGo handling. Create, read, update, delete and open the associated remote post. Keep the server-provided canonical link and bind the remote ID to the source instance. The selected blog controls visibility.

Do not implement PrivateBin, hosted Write.as support, draft publication, collection migration, native image uploads, or changes to existing accounts.

## Validation

- Check the token, collection discovery, publish, read, update, deletion and canonical URL against the adapter's API contract.
- Run type checking, the test suite and the plugin build.
- With a dedicated test instance, verify Cfg / Pub / Upd / Del / Img / 查看 and help in SiYuan. Track those results in the platform checklist and retain test account settings.
