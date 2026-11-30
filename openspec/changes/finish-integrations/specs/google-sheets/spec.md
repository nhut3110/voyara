# Google Sheets destination and retries

- Owners with recent reauthentication and a connected Google account may choose a Google spreadsheet using Picker, restricted to spreadsheet MIME type; create-new remains supported.
- Picker access token exists only in client memory, comes from a CSRF-protected server route and is never logged or persisted. OAuth refresh credentials remain in Vault.
- The browser API key must be restricted by Google to Picker API and authorized website origins; the numeric Google Cloud project number is supplied as app ID. If either is missing, no Picker control is shown.
- Choosing a file sets a new connection generation. Worker creates its own marked worksheet, preserving other worksheets. Google ACL remains independently controlled by the user.
- Internal quota exhaustion and Google 429 delay pending work by one minute without consuming the failure budget. Owner resync may requeue dead-lettered work.
- Production cron sends authenticated worker requests using a Vault secret and removes presence records older than a day every15minutes.
- Public readiness depends on the correct production env, provisioned Picker API/key, deploy and user-approved verification.
