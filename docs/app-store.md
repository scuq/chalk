# App Store submission material

This file holds drafts for the owner to enter in App Store Connect.
It is the record of phase 136, slice 136-7 (see [phases/PHASE-136-IOS.md](phases/PHASE-136-IOS.md)).
The owner decided on 2026-12-25 to prepare an App Store release from TestFlight.

The character limits in this file come from the owner's brief.
Check each limit in App Store Connect when you paste a text.
Nothing here is legal advice.

The pages that Apple links from the listing are in this repository:

- Privacy policy: [privacy.md](privacy.md)
- Support page: [support.md](support.md)

## App information

| Field | Proposal |
|---|---|
| Name | chalk |
| Subtitle (at most 30 characters) | Self-hosted encrypted chat |
| Primary category | Social Networking |
| Privacy policy URL | <https://github.com/scuq/chalk/blob/main/docs/privacy.md> |
| Support URL | <https://github.com/scuq/chalk/blob/main/docs/support.md> |
| Marketing URL | none |

The name must be unique on the App Store.

Category reason: the app is a chat for groups of people, and Apple lists messaging apps under Social Networking.
The other candidate is Productivity.
Productivity fits a team that hosts chalk for work.
The primary category does not change how Apple reviews the app.

## Description

The text below is plain and states only facts that the README and the threat model support.
It has fewer than 4000 characters.

```
chalk is a group chat that you host yourself. This app connects to a chalk server: your own, or the server of a person who invited you. The app has no server of its own. You need an account on a chalk server to use it.

What you can do:
- Talk in channels, in direct messages, and in threads. Reply, quote, react with emoji, edit your own messages, and set reminders on a message.
- Send pictures, video, and files.
- Make voice and video calls. The camera can blur the room behind you, and a call can continue in a small window while you use another app.
- Keep a call running when you lock the screen or switch to another app.
- Keep a list of up to 20 servers and switch between them.

Privacy:
- Messages, edits, reactions, attachments, and profile pictures are encrypted on your device with keys that the server does not have. The server stores only ciphertext.
- The server still sees who is in a channel and when messages arrive.
- Notifications show the real text only on your phone. Apple gets the device token and ciphertext. A notification needs a server whose operator set it up for this app.
- chalk has no advertising, no analytics, and no tracking.

Sign-in needs your password and a code from an authenticator app. Passkeys do not work in this app. The app opens links in your browser and shows only the page of your server.

chalk is open source. Its source code and its threat model are public. The threat model says what the encryption protects, and what it does not protect.
```

## Promotional text

At most 170 characters.

```
Group chat on a server that you or your team run. Messages are end-to-end encrypted. Voice and video calls keep running when you switch apps.
```

## Keywords

At most 100 characters, separated by commas.

```
chat,group chat,encrypted,self-hosted,voice,video call,messenger,e2ee,private,team,server
```

## Screenshots

App Store Connect needs two sets, because the app targets iPhone and iPad (`TARGETED_DEVICE_FAMILY` is 1,2):

- iPhone, 6.9-inch display: 1320 by 2868 or 1290 by 2796 pixels, portrait.
- iPad, 13-inch display: 2064 by 2752 or 2048 by 2732 pixels, portrait.

The owner takes the screenshots on the review instance, with the demo content of phase 139.
Do not use a screenshot of a real conversation.

Suggested shots, in this order:

1. The conversation list with channels and a friend.
2. A conversation with a reaction, a reply, and a thread.
3. A call with two cameras.
4. The server screen with the list of servers.
5. The security part of the profile.

## Privacy nutrition label

This is the decision behind `ios/chalk/PrivacyInfo.xcprivacy`.
The label in App Store Connect and the manifest must say the same.
The owner decided on 2026-12-25, after a check against the page of Apple, [App privacy details](https://developer.apple.com/app-store/app-privacy-details/), read on 2026-12-25.

Data linked to you, used for App Functionality, not used for tracking:

- Contact Info: Email Address. The server stores the email address of the account.
- Contact Info: Name. The server stores the user name and the display name.
- Identifiers: User ID. The server gives each account an identifier.
- Identifiers: Device ID. This covers the IP address and the user agent of each session, and the device token of a push registration. The server uses them for sessions and for security. This mapping is conservative, because Apple names neither of them.
- User Content: Emails or Text Messages. Apple lists "sender, recipients, and contents" for an app that offers private messaging. The server reads the sender, the channel, and the time of each message. It does not read the contents.
- User Content: Other User Content. The server stores the names of channels as plain text.

Tracking: no.
All other data types: not collected.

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
No slice has put this in the label yet. The report function (phase 162) is built.
Check the label again before the next submission.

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
The wording of the questions can change, so answer what the questionnaire asks.
This is the proposal:

- Violence, sexual content, nudity, profanity, horror, drugs, alcohol, gambling, and contests: none. The developer provides no such content.
- User-generated content and messaging: yes. Users write messages and send files to each other.
- Unrestricted web access: no. The shell keeps the web view on the server that the user chose, and it opens other links in the browser (see PHASE-136, slice 136-2).
- Advertising: none.
- Made for Kids: no. The privacy policy says that chalk is not made for children.

The likely result is left to App Store Connect.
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
The review notes below claim the report function.
The report function covers the report and the timely answer of the operator.
The owner decided on 2026-12-25 to build a block function (phase 163, [phases/PHASE-163-BLOCK.md](phases/PHASE-163-BLOCK.md)).
Phase 163 is built: the server (slice 163-1), the block and unblock actions (slice 163-2), and the collapse of channel messages with the stop of sounds and notifications (slice 163-3).
The review notes below claim them.
The conversation list, the sidebar previews, and the search results still show the messages of a blocked user. The review notes do not claim that these are hidden.

## Export compliance

App Store Connect asks the encryption questions for each build.
`ios/Info.plist` must not hold the key `ITSAppUsesNonExemptEncryption`.
The first upload of version 0.12.5 failed on 2026-11-16 because the key was `true` with no compliance code. The record is in the section "First upload failure" of [phases/PHASE-136-IOS.md](phases/PHASE-136-IOS.md).

Answers for each build:

- The app uses encryption: yes.
- The encryption is standard algorithms in addition to the encryption of the operating system. This is the decision of the owner of 2026-11-16.

What the build contains:

- The notification extension decrypts pushes with CryptoKit, which belongs to the operating system.
- Release builds hold WebRTC, and WebRTC holds BoringSSL. WebRTC uses DTLS-SRTP with standard algorithms. Decision of the owner, 2026-12-25: the answer of 2026-11-16 also covers BoringSSL inside WebRTC in release builds.
- The web client comes from the server at run time. It is not part of the binary.

Two questions stay open. The decision of 2026-12-25 does not close them:

- The annual self-classification report to the US authorities for mass-market encryption. Check what applies and when it is due.
- The question about distribution in France, if Apple asks it.

## Upload and release checklist

1. Run `tools/ios-version.sh` on the Mac. It sets `MARKETING_VERSION` of the app and of the push extension to the topmost version of `CHANGELOG.md`, today 0.16.0, and sets the build number to 1. The project file is at 0.14.1 today.
2. Archive the app in Xcode.
3. Upload the archive to App Store Connect.
4. Wait for the processing of the build. Answer the encryption questions of the build.
5. Run an internal TestFlight test of the build.
6. Check the entitlement of the archived app. `ios/chalk/chalk.entitlements` says `development` for `aps-environment`. Run `codesign -d --entitlements :- chalk.app` on the archived app and read the value. It must be `production`, because a TestFlight build or an App Store build sends to the production host of Apple (phase 136, slice 136-4a).
7. In App Store Connect, make a new version of the app.
8. Select the processed build.
9. Enter the metadata of this file: description, promotional text, keywords, URLs, screenshots, category, age rating, and the privacy label.
10. Enter the review information: the reviewer account and the review notes (see the next section). Put the real credentials in App Store Connect only, never in the repository.
11. Choose the release type: manual, automatic, or phased.
12. Submit the version for review.

Before step 12, the review instance must be up (`chalkctl review up`) with registration closed. The demo users and the reviewer account must also exist (phase 139, slice 139-4).

## Review notes (App Store Connect → App Review Information)

The owner pastes the text in the block below into the field "Notes".
Replace each placeholder in angle brackets in App Store Connect.
Never write the real values in this file.
The limit of the field is possibly 4000 characters.

Decisions that the owner makes before the paste:

- A demo user must be in the voice room, or a second device must join it, when the reviewer tests the call. The notes say that a demo user joins, so keep this true.
- A message from a demo user must be in the demo channel, so the reviewer sees the message menu with the item report. The menu shows the item only for a message that another user sent.
- The reviewer account is deleted if the reviewer tests the deletion with it. Then the reviewer cannot sign in again. The notes name a separate account for the deletion test. Delete that line if you do not make the account.

```
chalk is a self-hosted chat. The app connects to a chalk server that the user enters on the first screen. This is a demo server for App Review only. It has its own database and no real users. Sign-in on this server needs the password only. There is no two-factor code.

Server address: https://chalk-a.abyle.org
User name: <reviewer user name>
Password: <reviewer password>

Demo users in the demo conversations: <demo user 1>, <demo user 2>, and <demo user 3>.

Steps:
1. Open the app. On the first screen, type the server address above and select **connect**.
2. Sign in with the user name and the password.
3. Open the channel <demo channel name>. Read the messages and write one.
4. Open the voice room <voice room name> and select join. <demo user 1> is in the room, so you can hear and see a call. The app then shows its native call screen.
5. Optional: turn on the camera and the background blur, and then open another app. The call continues in a small window.

Account deletion (guideline 5.1.1(v)): select Profile, then security, then delete account. Type the user name and select Continue. On this server the password alone confirms the deletion. A normal server also asks for a two-factor code. To keep your sign-in, delete the account <deletion test user> with the password <deletion test password>.

Reporting (guideline 1.2): open the menu of a message that <demo user 1> sent, and select report... Choose a reason, add a note if you want, and select send report. The report goes to the operator of the server. The reporter can choose to share the text of the message. The operator lists the reports in the admin panel, and can block or delete the account of the sender.

Blocking (guideline 1.2): open the menu of a message that <demo user 1> sent, and select block sender... Select block to confirm. The server then refuses friend requests, calls, and direct messages from <demo user 1> to you, and sends you no push notifications from them. Their messages in shared channels collapse to one line. Select show to read one. To unblock, open friends, select the tab blocked, and select unblock.

Passkeys: do not use passkeys. Sign in with the password. WebKit refuses WebAuthn for a server domain that the build does not list. This is a known limit.

Guideline 4.2: the app is not a web view of a web site. A native part of the app does these things:
- A native WebRTC call engine in Swift. It sends and receives the audio and video of a call, and it draws a native call screen. The camera blur uses the Vision framework.
- Picture in Picture for calls, with AVPictureInPictureVideoCallViewController.
- A notification service extension. It decrypts end-to-end encrypted push notifications on the device with CryptoKit (RFC 8291). Apple sees only ciphertext.
- Registration for remote notifications, with the Apple Push Notification service.
- Background audio, so a call continues when the screen is locked.
- A call observer (CXCallObserver) that mutes chalk when a phone call starts. The app is not a CallKit provider.
- Keychain sharing between the app and the extension, for the key that decrypts pushes.
- A list of up to 20 servers, and a check that an address is a chalk server before the app saves it.
- Recovery of the page after iOS stops its process, which keeps the place where the user was reading.
- Download of files with the share sheet.

Contact for questions: <contact name> at <contact phone> and <contact email>.
```
