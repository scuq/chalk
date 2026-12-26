# appstore - the material to enter in App Store Connect

This directory holds the text and the screenshots for the App Store listing of the chalk iOS app.
Each text field has its own file, so a copy takes exactly one field.
The rationale, the decisions, and the submission checklist are in [../../docs/app-store.md](../../docs/app-store.md).
The state of this file is 2026-12-26, for version 0.16.3 of the app.

Never write real credentials in this directory.
The reviewer user name and password stay in App Store Connect only.
Nothing here is legal advice.

## Files

Apple limits come from the owner's brief.
Check each limit in App Store Connect when you paste a text.
The counts below are characters, and for the keywords also bytes.

| Field in App Store Connect | File | Limit | Count |
|---|---|---|---|
| Name | `name.txt` | 30 | 5 |
| Subtitle | `subtitle.txt` | 30 | 26 |
| Promotional Text | `promotional-text.txt` | 170 | 141 |
| Description | `description.txt` | 4000 | 1494 |
| Keywords | `keywords.txt` | 100 bytes | 89 characters, 89 bytes |
| What's New in This Version | `whats-new.txt` | 4000 | 944 |
| App Review Information, Notes | `review-notes.txt` | 4000 (possibly) | 3535 |

Rules for the files:

- `keywords.txt` has commas and no spaces after the commas.
- `whats-new.txt` is the text for 0.16.3. It covers `## v0.16.1` to `## v0.16.3` in `CHANGELOG.md`, because 0.16.1 and 0.16.2 were never uploaded. Write a new text for each version.
- `review-notes.txt` has two placeholders: `<reviewer user>` and `<password>`. Replace both in App Store Connect.
- `review-notes.txt` names the demo users ada, kai, and noa, and the channel general.
- Contact name, phone number, and email address have their own fields in App Review Information. The notes do not repeat them.

## Screenshots

App Store Connect needs one set for each device size, because the app targets iPhone and iPad (`TARGETED_DEVICE_FAMILY` is 1,2).

| Slot | Size in pixels | Directory | Files |
|---|---|---|---|
| iPhone, 6.9-inch display | 1320 by 2868 | `screenshots/iphone-6.9/` | `01-list`, `02-conversation`, `03-thread`, `04-servers`, `05-security` |
| iPad, 13-inch display | 2064 by 2752 | `screenshots/ipad-13/` | `02-conversation`, `03-thread`, `04-servers`, `05-security` |

Upload the files in the order of their numbers.
The iPad set has no `01-list`, because the iPad uses the desktop layout and its list screen is an empty pane.

How the screenshots were made:

- An XCUITest target ran in the iOS 27.3 simulator. The target exists only in a scratch copy on the Mac, and not in the repository.
- The server was a development chalkd with version 0.16.1. The user was the demo user kai.
- The demo users ada, kai, and noa have the channels general and gamenight (with reactions and a thread) and a direct message.
- The settings were dark appearance, status bar at 9:41, and the seasonal scene off.
- The server list shows placeholder hostnames.
- A screenshot of a voice call was not possible, because the simulator has no camera. The thread screenshot takes its place.

## Answers for the forms

### App information

| Field | Answer |
|---|---|
| Primary category | Social Networking |
| Secondary category | not set (the owner decides) |
| Price | Free |
| Privacy policy URL | <https://github.com/scuq/chalk/blob/main/docs/privacy.md> |
| Support URL | <https://github.com/scuq/chalk/blob/main/docs/support.md> |
| Marketing URL | none |

The reason for the category, and the rule that the name must be unique, are in [../../docs/app-store.md](../../docs/app-store.md).

### App privacy

The label and `ios/chalk/PrivacyInfo.xcprivacy` must say the same.
The owner decided on 2026-12-25.

Data linked to the user, with the purpose App Functionality, not used for tracking:

- Contact Info: Email Address
- Contact Info: Name
- Identifiers: User ID
- Identifiers: Device ID
- User Content: Emails or Text Messages
- User Content: Other User Content

Tracking: no.
All other data types: not collected.

A report that shares the text of a message (phase 162) needs no new data type.
The data type Emails or Text Messages already covers it.
The reasons for each type are in "Privacy nutrition label" of [../../docs/app-store.md](../../docs/app-store.md).

### Age rating

Answer what the questionnaire asks, because the wording can change.
These are the answers:

- Violence, sexual content, nudity, profanity, horror, drugs, alcohol, gambling, and contests: none.
- User-generated content and messaging: yes.
- Unrestricted web access: no.
- Advertising: none.
- Made for Kids: no.

Read the rating that App Store Connect computes, and compare it with the privacy policy.

### Content rights

The owner decides.
These facts matter for the answer:

- The app shows messages and files that the users write and send.
- The web bundle holds a sound pack of a third party under the MIT license, with its license text beside it.
- The app has a licenses screen.

### Pricing and availability

- Price: free.
- Availability: all countries except France. See "France" below.

### EU Digital Services Act trader status

Apple asks for the trader status of the developer in App Store Connect when the app is available in the EU.
Answer: the owner is not a trader. The owner decided this on 2026-12-26.

### Version and review

- Start the upload. The default path is GitHub. On a `v*` tag, the release workflow uploads the app if the iOS sources changed since the previous tag. For a manual run, go to Actions, then **ios**, then **Run workflow**, and turn **upload** on. With **upload** off, the run is a dry run. The Mac is the fallback: `tools/ios-version.sh`, then Archive and upload in Xcode. The record is in `docs/phases/PHASE-136-IOS.md`, slice 136-10.
- Choose the processed build of version 0.16.3.
- Answer the encryption questions of the build as in "Export compliance" below.
- Enter the review information from `review-notes.txt`. The review instance is `https://chalk-a.abyle.org` (phase 139).
- Choose the release type: manual, automatic, or phased.

## Export compliance

App Store Connect asks the encryption questions for each build.
Keep the key `ITSAppUsesNonExemptEncryption` out of `ios/Info.plist`.
The first upload failed when the key was `true` and the build had no compliance code.

What the app binary contains:

- CryptoKit in `ios/PushShared/PushCrypto.swift`: P-256 ECDH, HKDF, AES-GCM, and the decryption of web-push payloads (RFC 8291).
- Security.framework, for the Keychain.
- The WebRTC framework (Swift package `stasel/WebRTC` 157.0.0). It bundles BoringSSL and uses DTLS-SRTP with standard algorithms. The operating system does not supply this cryptography.

The end-to-end message encryption of chalk (X25519, Ed25519, and AES-256-GCM in WebCrypto) is in the web client.
The app loads the web client from the server at run time, so it is not in the binary.
The app is still an encryption product, and the answers below do not depend on this.

Answers for each build:

1. Does your app use encryption: yes.
2. Type: "Standard encryption algorithms instead of, or in addition to, using or accessing the encryption within Apple's operating system". The owner recorded this decision on 2026-11-16.
3. Proprietary algorithms: none.

### France

Apple requires a French encryption declaration (ANSSI) only if the app is distributed in France.
Decision of the owner, 2026-12-26: chalk is not distributed in France.
In the availability settings of App Store Connect, exclude France.
No French encryption declaration is necessary while France is excluded.
Before you add France, file a declaration.

### United States

The BIS pages on mass-market items and on the annual self-classification report describe a report for items that are exported under License Exception ENC, section 740.17(b)(1).
The report is due on 1 February of the next year.
A calendar year with no exports needs no report.

UNVERIFIED: this text comes from the two BIS pages, and nobody checked it against the rule itself.
A BIS rule of 2021 possibly removed the report for most mass-market end products.
The source code of chalk is public, and this possibly matters.
Decision of the owner, 2026-12-26: the owner accepts that this check is open, and the status stays UNVERIFIED.
The owner must check both points before 1 February 2027.
The date is an item in `docs/open-items.md`.

### Sources

- <https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption/>
- <https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance>
- <https://www.bis.gov/learn-support/encryption-controls/mass-market>
- <https://www.bis.gov/learn-support/encryption-controls/annual-self-classification>

## Reviewer instructions

The notes in `review-notes.txt` tell the reviewer where the functions are:

- Delete the account: **Profile**, **security**, **delete account**. On the review instance the password alone confirms it.
- Report a message: the message menu.
- Block a user: the message menu, or the name menu in the sidebar.
- Unblock a user: **friends**, then the tab **blocked**.
- Notifications: the app asks for permission after sign-in.

Before you submit, the owner makes sure of these points:

- A demo user is in a voice room, or a second device joins it, when the reviewer tests a call.
- A message from a demo user is in the channel general. The message menu shows the item report only for a message that another user sent.
- The reviewer account is the account that the notes tell the reviewer to sign in with. If the reviewer deletes it, the reviewer cannot sign in again.
- Decision of the owner, 2026-12-26: there is no separate account for the deletion test. The notes say that the deletion of the signed-in account ends the session.
