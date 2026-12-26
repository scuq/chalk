# App Store submission material

This file holds the rationale, the decisions, and the submission checklist for the App Store listing.
The text of each field and the answers for each form are in [../ios/appstore/README.md](../ios/appstore/README.md).
It is the record of phase 136, slice 136-7 (see [phases/PHASE-136-IOS.md](phases/PHASE-136-IOS.md)).
The owner decided on 2026-12-25 to prepare an App Store release from TestFlight.

Nothing here is legal advice.

The pages that Apple links from the listing are in this repository:

- Privacy policy: [privacy.md](privacy.md)
- Support page: [support.md](support.md)

## App information

The name, the subtitle, the category, and the URLs are in [../ios/appstore/README.md](../ios/appstore/README.md).
The name must be unique on the App Store.

Category reason: the app is a chat for groups of people, and Apple lists messaging apps under Social Networking.
The other candidate is Productivity.
Productivity fits a team that hosts chalk for work.
The primary category does not change how Apple reviews the app.

## Listing text

The description, the promotional text, the keywords, and the text of What's New are in [../ios/appstore/](../ios/appstore/), one file for each field.
The description states only facts that the README and the threat model support.

## Screenshots

The screenshots are done, and they are in `ios/appstore/screenshots/`.
The slots and the way they were made are in [../ios/appstore/README.md](../ios/appstore/README.md).
They show demo content of the phase-139 kind, and no real conversation.
The shot of a call is missing, because the simulator has no camera.

## Privacy nutrition label

This is the decision behind `ios/chalk/PrivacyInfo.xcprivacy`.
The label in App Store Connect and the manifest must say the same.
The owner decided on 2026-12-25, after a check against the page of Apple, [App privacy details](https://developer.apple.com/app-store/app-privacy-details/), read on 2026-12-25.

The data types of the label are in [../ios/appstore/README.md](../ios/appstore/README.md).
The reason for each type:

- Email Address: the server stores the email address of the account.
- Name: the server stores the user name and the display name.
- User ID: the server gives each account an identifier.
- Device ID: this covers the IP address and the user agent of each session, and the device token of a push registration. The server uses them for sessions and for security. This mapping is conservative, because Apple names neither of them.
- Emails or Text Messages: Apple lists "sender, recipients, and contents" for an app that offers private messaging. The server reads the sender, the channel, and the time of each message. It does not read the contents.
- Other User Content: the server stores the names of channels as plain text.

What Apple says on the page, and how the decision follows it:

- Apple defines "collect" as sending data off the device and storing it "in a readable form" for longer than the request needs. Message bodies, attachments, and profile pictures are end-to-end encrypted, so the server cannot read them. They are not collected.
- Apple says to declare emails or text messages if the app offers in-app private messaging between users.
- For IP addresses, Apple says to declare the data types that match the use of the address. Examples are precise location, coarse location, device ID, and diagnostics. Apple does not name push tokens or user agents.
- App Functionality covers authentication, fraud prevention, and security measures.

Why the app declares these types:
The app sends data only to the server that the user chooses.
The owner runs servers (the production host and the review instance).
For the users of those servers, the developer is the operator, so the developer holds the data.
The owner chose to declare more and not less.

A shared report excerpt (phase 162) is the text of a message that the reporter chose to share.
The server stores it as plain text.
The declared data type Emails or Text Messages already covers it, so the label does not change.

Required-reason APIs in the manifest:

- `NSPrivacyAccessedAPICategoryUserDefaults`, reason `CA92.1`. The app stores the server list and its settings (`ios/Shared/SettingsStore.swift`, `ios/Shared/AppModel.swift`, `ios/Shared/ServerList.swift`).
- `NSPrivacyAccessedAPICategorySystemBootTime`, reason `35F9.1`. The app measures time with `ProcessInfo.systemUptime` in `ios/chalk/ChalkWebView.swift` and in the call engine under `ios/chalk/Call/`.

The reason codes were checked against secondary sources: the documentation of .NET MAUI, of Bugsnag, of Usercentrics, and of Expo.
They were not checked against the page of Apple.
Check the codes against the current Apple list before the first submission.

The push extension (`ios/chalkPush`) uses no required-reason API, so it has no manifest.
`TestPushExtensionUsesNoRequiredReasonAPI` in `tools/ios_privacy_test.go` fails if this changes.

## Age rating

App Store Connect computes the rating from a questionnaire.
The answers are in [../ios/appstore/README.md](../ios/appstore/README.md).
The reasons:

- The developer provides no violent, sexual, or similar content.
- Users write messages and send files to each other, so the answer for user-generated content and messaging is yes.
- The shell keeps the web view on the server that the user chose, and it opens other links in the browser (see PHASE-136, slice 136-2). So the answer for unrestricted web access is no.
- The privacy policy says that chalk is not made for children.

The owner must read the computed rating and compare it with the privacy policy.

### Guideline 1.2: user-generated content

Apple expects an app with user-generated content to give these things:

- A way to filter objectionable material.
- A way to report offensive content, with a timely answer.
- A way to block abusive users.
- Published contact information.

What chalk has, checked in the code on 2026-12-25:

- Contact information: the support page and the GitHub issues page.
- A user can remove a friend (`friend_remove` in `web/src/components/App.tsx`), and can decline a friend request.
- A user can block another user (phase 163). The block actions are in the message menu, in the roster name menu, and in the friends panel, tab blocked. The user can also unblock there. The server then refuses friend requests, calls, and DM sends from the blocked user, and sends no push from them. The client collapses their messages in shared channels, with a show button, and gives no sounds or notifications for them (`friend_block` and `friend_unblock` in `web/src/components/App.tsx`).
- The owner of a channel can remove a member (`onRemoveMember` in `web/src/components/App.tsx`).
- The administrator of a server can block, unblock, soft-delete, and delete a user for good, and can blacklist an email address (`web/src/components/AdminPanel.tsx`).
- Messages can be deleted under the rules of each channel.
- A user can report a message from its menu (phase 162). The administrator of the server lists the reports in the admin panel, tab reports, and records how each report was resolved. From a report the administrator can go to the sender in the users tab, and can block or delete the account there.

What chalk does not have:

- No content filter. The server cannot read message bodies, so it cannot filter them.

This is an open risk. Apple can reject the app under guideline 1.2.
The owner decided on 2026-12-25 to build a report function (phase 162, [phases/PHASE-162-REPORT.md](phases/PHASE-162-REPORT.md)).
A user reports one message to the operator of the server. The reporter can choose to share the text of the message.
Phase 162 is built: the server (slice 162-1), the message menu and the dialog (slice 162-2), and the admin tab (slice 162-3).
The review notes claim the report function.
The report function covers the report and the timely answer of the operator.
The owner decided on 2026-12-25 to build a block function (phase 163, [phases/PHASE-163-BLOCK.md](phases/PHASE-163-BLOCK.md)).
Phase 163 is built: the server (slice 163-1), the block and unblock actions (slice 163-2), and the collapse of channel messages with the stop of sounds and notifications (slice 163-3).
The review notes claim them.
The conversation list, the sidebar previews, and the search results still show the messages of a blocked user. The review notes do not claim that these are hidden.

## Export compliance

The answers, the contents of the build, and the open questions on France and on the United States are in the section "Export compliance" of [../ios/appstore/README.md](../ios/appstore/README.md).
`ios/Info.plist` must not hold the key `ITSAppUsesNonExemptEncryption`.
The first upload of version 0.12.5 failed on 2026-11-16 because the key was `true` with no compliance code. The record is in the section "First upload failure" of [phases/PHASE-136-IOS.md](phases/PHASE-136-IOS.md).
Decision of the owner, 2026-12-25: the answer of 2026-11-16 also covers BoringSSL inside WebRTC in release builds.
Decision of the owner, 2026-12-26: chalk is not distributed in France, so no French encryption declaration is necessary. Before France is added, a declaration must be filed. The answer is in the section "France" of the README.
Decision of the owner, 2026-12-26: the owner accepts the open check of the United States annual self-classification report. It stays UNVERIFIED, and the owner checks it before 1 February 2027. The item is in [open-items.md](open-items.md).
Decision of the owner, 2026-12-26: the owner is not a trader under the EU Digital Services Act. The answer is in the section "EU Digital Services Act trader status" of the README.

## Upload and release checklist

1. Start the upload. The default path is GitHub (slice 136-10):
   - On a `v*` tag, the release workflow uploads the app if the iOS sources changed since the previous tag. The version is the tag, and the build number is the GitHub run number.
   - For a manual run, go to Actions, then **ios**, then **Run workflow**. Turn **upload** on. With **upload** off, the run is a dry run.
   - To upload although the iOS sources did not change, run the release workflow by hand with `force_ios` on.
   - The first run on GitHub has not happened yet. Do a dry run first.
2. Fallback, from the Mac: run `tools/ios-version.sh`. It sets `MARKETING_VERSION` of the app and of the push extension to the topmost version of `CHANGELOG.md`, 0.16.3, and sets the build number to 1. The owner ran it on 2026-12-26, so the project file is at 0.16.3, build 1. Then archive the app in Xcode.
3. Fallback, from the Mac: upload the archive to App Store Connect.
4. Wait for the processing of the build. Answer the encryption questions of the build.
5. Run an internal TestFlight test of the build.
6. Check the entitlement of the archived app. `ios/chalk/chalk.entitlements` says `development` for `aps-environment`. Run `codesign -d --entitlements :- chalk.app` on the archived app and read the value. It must be `production`, because a TestFlight build or an App Store build sends to the production host of Apple (phase 136, slice 136-4a).
7. In App Store Connect, make a new version of the app.
8. Select the processed build.
9. Enter the metadata from [../ios/appstore/](../ios/appstore/): the text of each field, the screenshots, the category, the URLs, the age rating, the content rights, and the privacy label. France is excluded from availability (2026-12-26). Open: the owner has not entered this material yet.
10. Enter the review information: the reviewer account and `ios/appstore/review-notes.txt` (see the next section). Put the real credentials in App Store Connect only, never in the repository.
11. Choose the release type: manual, automatic, or phased.
12. Submit the version for review. This is the App Review submission, and it is open.

Before step 12, the review instance must be up (`chalkctl review up`) with registration closed.
The owner says on 2026-12-26 that the review instance is ready. The review information (sign-in) went in with the TestFlight submission.

## Review notes

The text for the field "Notes" of App Review Information is in [../ios/appstore/review-notes.txt](../ios/appstore/review-notes.txt).
It has two placeholders, for the reviewer user name and the password.
Never write the real values in the repository.

Decision of the owner, 2026-12-26: the review notes give no separate account for the deletion test.
The notes say that the deletion of the signed-in account ends the session.

Other decisions that the owner makes before the submission are in the section "Reviewer instructions" of [../ios/appstore/README.md](../ios/appstore/README.md).
The notes claim the report function (phase 162), the block function (phase 163), the account deletion (phase 161), and the native parts of the app for guideline 4.2.
