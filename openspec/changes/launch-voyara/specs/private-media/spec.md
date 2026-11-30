## ADDED Requirements

### Requirement: Upload and capture
The system SHALL allow one optional memory image per expense and one owner-managed space cover, supporting browser camera intent and gallery fallback without blocking a valid expense on optional image failure.

#### Scenario: Image upload fails
- **GIVEN** all required expense fields are valid but image processing failed
- **WHEN** the user explicitly chooses to save without the image
- **THEN** the expense saves once and an independent retry remains available

### Requirement: Validated raster processing
The system SHALL enforce a3MiB server-upload ceiling after optional preparation of original files up to10MiB and a20megapixel decode limit, verify actual JPEG/PNG/WebP content, normalize orientation, remove EXIF/GPS and reencode bounded private image and thumbnail outputs.

#### Scenario: Spoofed SVG
- **GIVEN** an SVG or executable has a.jpg filename and image MIME header
- **WHEN** it is uploaded
- **THEN** decoding rejects it and no ready attachment is published

#### Scenario: GPS-bearing photo
- **GIVEN** a supported photo contains orientation and GPS metadata
- **WHEN** processing succeeds
- **THEN** the displayed output is correctly oriented and contains no GPS metadata

### Requirement: Authorized private delivery
The system SHALL prohibit direct browser Storage reads and signed-URL creation and proxy every image or thumbnail only after current member and same-space parent authorization.

#### Scenario: Known object path
- **GIVEN** a removed member knows a prior object path
- **WHEN** they request Storage access or a new proxy download
- **THEN** the request is denied without returning bytes

#### Scenario: Cross-space thumbnail
- **GIVEN** a user requests another tenant's attachment ID
- **WHEN** the thumbnail route executes
- **THEN** no image or attachment metadata is returned

### Requirement: Safe replacement and cleanup
The system SHALL keep an existing linked image until a replacement is ready and committed, expire unlinked uploads after24 hours and enforce byte reservations and storage quota server-side.

#### Scenario: Replacement processor failure
- **GIVEN** an expense has a ready image
- **WHEN** its replacement fails decoding
- **THEN** the old image remains linked and usable

#### Scenario: Abandoned upload
- **GIVEN** a pending attachment has expired without a parent link
- **WHEN** cleanup executes twice
- **THEN** the object is removed idempotently without affecting another space



### Requirement: Vercel-safe private image transport
The system SHALL keep upload requests below Vercel baseline body limits through bounded client preparation and server validation, and SHALL deliver private images without public optimizer caching.

#### Scenario: Vercel-safe image upload
- **GIVEN** a supported original image is up to10MiB
- **WHEN** client preparation succeeds or fails
- **THEN** only a file at most3MiB is submitted through the BFF or the user receives a smaller-image request, and server validation remains mandatory

#### Scenario: Private image optimizer isolation
- **GIVEN** an image belongs to an authenticated space
- **WHEN** it is rendered by Next.js
- **THEN** its bytes are fetched through the authorized private proxy without public optimizer caching or exposing a reusable signed Storage URL
