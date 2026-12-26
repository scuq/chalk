# Changelog

What changed in chalk, in plain language — newest first. Version numbers are
the release tags: one `vX.Y.Z` tag builds both the container image and the
matching `chalkctl` binary. Day-of releases are grouped by theme rather than
listed one patch version at a time.

The engineering-level history (which slice shipped what) lives in
[docs/phase-log.md](docs/phase-log.md).

---

## v0.16.3 — 26 December 2026 — Notifications on by default in the iOS app, and updated libraries

### Added
- In the iOS app on iPhone and iPad, chalk now asks to send you notifications after you sign in. It starts with direct messages. If you turn notifications off in settings, they stay off on that device. Browsers do not change.

### Changed
- The desktop app now runs on a newer Electron, with its security fixes. The server and the apps also run on updated libraries.

## v0.16.2 — 26 December 2026 — iPad top bar below the status bar

### Fixed
- On an iPad, the top bar of the chalk app no longer sits under the status bar. Before, the clock and the battery covered the logo and the user menu.

## v0.16.1 — 26 December 2026 — Report, block, and delete your own account

### Added
- You can now block a user. Open the menu of a message that someone else sent, and select block sender. Or open the name menu of a friend in the sidebar, and select block. The blocked user can no longer send you friend requests, call you, or write to you in a direct message. You get no push notifications from them. In channels that you share, their messages are collapsed, with a show link, and you get no sounds or notifications for them. If you were friends, the friendship ends. To unblock a user, open friends and select blocked.
- You can now report a message to the operator of your server. Open the menu of a message that someone else sent, and select report. Choose a reason, add a note if you want, and choose if you share the text of the message. The server cannot read the message, so the operator sees the text only if you share it. Attachments are never shared.
- You can now delete your account yourself. Open your profile, select security, and select delete account. Type your user name, and then give your password and a two-factor code. Your direct messages are deleted for both people. A channel that you own passes to another member. Your messages in other channels stay, shown without your name. This device forgets your keys.
- The operator of your server now has a reports tab in the admin panel. It lists the reported messages, with the text of a message if the reporter shared it. A report links to the sender in the users list. The operator records how each report was resolved.

### Fixed
- On a phone, if you hold a message a little longer, its menu no longer closes when you let go. The menu also no longer shows text-selection handles or the Copy and Translate bubble. The same is true for the menu of a conversation in the list.
- Removing a friend did nothing, and the friend stayed. Now the friend is removed.
- An administrator can now delete a user who has direct messages. Before, the delete failed and the user stayed. Now chalk deletes the direct messages of the user for both people. A channel that the user owned passes to another member. If no other member remains, chalk deletes the channel. Messages that the user sent in other channels stay. The other members now see the user leave, and a call shows the user leaving.

## v0.16.0 — 25 December 2026 — Your microphone in the room header and linked neighbors

### Added
- On the desktop, the header of a voice room now shows your microphone while you are in that call. A small microphone icon shows the state. A line through it means that you are muted. A red dot means that chalk could not use the microphone that you chose. A faint bar to the right of the icon moves with your input level. Point to the icon to read the full text: the name of the microphone, if you are muted, and any notice. Click the icon to see the level in dB and to open the voice settings. The phone layout does not change.

### Changed
- The red LIVE dot of a voice room now blinks for one minute instead of five before it stays on. The setting **keep the live dot blinking** still applies.
- The option "someone in the call sits next to me" is now **sits next to me** in the microphone settings. You link the people who sit in the same room as you. The option switches on by itself while one of them is in your voice room. Only the voice of a linked person raises the level that your microphone needs to open. The voices of other people in the call do not. If you turned the old option on in v0.15.12, link the person once. The old setting does not carry over.

### Fixed
- If chalk could not find the microphone that you chose, the notice "not found — using the system default" stayed on the screen. It stayed even after you picked a microphone that works. The notice now goes away when a microphone opens without a problem.

## v0.15.12 — 25 December 2026 — Voice activation that opens, auto tune, and longer sign-ins

### Added
- In "when i speak", the **auto tune** button next to **test** now places the two marks for you. Stay quiet for three seconds, and then speak for four seconds. chalk puts the marks between your room and your voice. If your voice is too close to the room, or chalk hears no voice, a note says so.
- A new option, "someone in the call sits next to me", is for two people in one room with headsets. While another person in the call talks, your microphone needs a louder voice to open, so their voice does not open your microphone. It works best when both people turn it on. It adds a short delay to what you send, and it applies to the one machine. Firefox does not support it, and the iOS app does not have it yet.

### Changed
- You now stay signed in while you use chalk, for up to one year from your sign-in. Before, a browser signed you out 30 days after sign-in, even when you used chalk every day. A device that you do not use for 30 days still signs you out. Every sign-in still needs your password and a code from your authenticator.
- The red LIVE dot of a voice room now blinks for five minutes after you see the room fill, and then stays on. This holds in the sidebar, in the header, and on the voice tab of the phone. To keep the dot blinking, select **keep the live dot blinking** in the Appearance settings. The setting applies to the one device. If your system asks for reduced motion, the dot never blinks. After a reload, the five minutes start again.

### Fixed
- The transmit mode "when i speak" never opened the microphone for some users. The default marks were too high for a quiet microphone, so only "always on" worked. The default marks are now lower. If you never moved the marks, chalk uses the new default.
- A change of transmit mode, speech mark, silence mark, or hold time during a call did nothing until you joined again. It now applies at once.

## v0.15.11 — 12 December 2026 — Phone sheets for message actions and who reacted

### Changed
- On a phone, the message actions now open as a sheet at the bottom of the screen. The sheet has the time, the quick reactions, and the actions in large rows. Edit and delete sit in a separate group. The sheet ignores taps for a short time after it opens.
- On a phone, the reactions under a message are easier to hit. They have more space between them and a larger touch area.

### Fixed
- On a phone, a long press near the bottom of the screen could put "delete" under your finger, and a tap right after it opened the delete question. The delete action is now never under your finger.
- On a phone, a long press on a reaction now shows the names of everyone who reacted. The sheet lists every reaction on the message. Before, the card showed at most 12 names.

## v0.15.10 — 11 December 2026 — A call panel without an outline

### Changed
- The call panel in a voice room and in a direct message call has no outline now. Before, the panel and each call tile had a border, so you saw two lines around each tile. The panel now fades in at the top and out at the bottom. The call tiles keep their own borders.

## v0.15.9 — 11 December 2026 — Compact call tile bars and the camera-off picture mid-call

### Fixed
- In a call, when another person turns their camera off, you now see their picture for the camera-off state. Before, you saw a black tile until you reloaded the page.

### Changed
- On the call tiles of other people, the dark bar at the bottom is now one row, like your own tile. The mute button sits beside the name, and the volume slider shows when you point at the tile or move the focus into it. On a touch screen the slider stays visible.

## v0.15.8 — 10 December 2026 — Calmer chat lines and a tighter Windows title bar

### Changed
- Day markers in a conversation are now an uppercase day name with a small bar beside it. The name lines up with the message times, and no lines run across the chat.
- The message box now sits on a slightly raised surface that fades in from the page color. The line above it is gone.
- In the Windows app, the minimize, maximize, and close buttons are narrower and sit close together at the right edge. The header now has the same height as on the other platforms, so the seasonal scene has room.

## v0.15.7 — 10 December 2026 — A sidebar to the window edge and a softer channel bar

### Changed
- On the desktop, the sidebar now reaches the left edge of the window, and the dark strip beside it is gone. The channel name bar now fades out softly at both ends and no longer has hard edges. The phone layout does not change.

## v0.15.6 — 9 December 2026 — Pictures and videos in their final size, and a quieter typing line

### Changed
- In the Windows app, the compact title bar is now on by default. You can turn it off with the compact title bar check box in the appearance settings, and a choice to turn it off stays. Screens without the chalk header, such as the sign-in screen, keep the normal title bar.
- The "is typing" line no longer reserves an empty row above the message box. It now sits on the right end of the line above the message box and shows three dots before the text. It takes no space, so nothing moves when it appears.

### Fixed
- A portrait video no longer leaves an empty area between the video and the line with the file name and the download button.
- Pictures, videos, and GIFs in a conversation now take their final size at once, so the conversation moves less while they load. If something above you grows during a touch or a glide, the conversation puts you back where you were at rest. A GIF that fails to load keeps its place and shows a notice.
- In the Windows app, the compact title bar no longer turns itself off if the app starts in a narrow window.

## v0.15.5 — 9 December 2026 — A compact title bar for the Windows app

### Added
- In the Windows app, an option in the appearance settings removes the title bar. The window buttons then move into the chalk header, and the header moves the window.

## v0.15.4 — 9 December 2026 — Six more camera-off personas

### Added
- Your call tile while your camera is off has six more picture choices. You can choose an investigator, a hacker, or a space officer, each as a man or a woman.

## v0.15.3 — 9 December 2026 — A persona on your call tile while your camera is off

### Added
- In your profile settings, you can choose the picture that others see on your call tile while your camera is off. You can choose from eight silhouettes, and the picture fills the tile. The default is the agent. Others see a change the next time they connect.

## v0.15.2 — 9 December 2026 — A themed Windows title bar and a new audio-only tile

### Added
- In the Windows app, the title bar takes the colors of the chalk theme and changes with it. The bar no longer shows the chalk icon and name again, because the page shows them directly below.

### Changed
- On the tile of a person without a camera, the name no longer shows under the icon. The label at the bottom of the tile shows it. The icon is now a figure in a hat, dark glasses, and a coat.

## v0.15.1 — 8 December 2026 — Audio-only call tiles and a Windows app that follows the default microphone

### Added
- In the Windows app, the microphone and speaker lists in the sound settings now mark the default device and the communications device of Windows. A line under each list names the Windows default device.

### Changed
- People in a call without a camera get a full-size tile again. The tile is black, with their name and an "audio only" icon. The volume slider for each person is on every tile of the grid.

### Fixed
- In the Windows app, if you change the Windows default microphone, a call with the microphone on the system default now moves to the new one. Before, the call stayed on the old microphone while it was still plugged in.

## v0.15.0 — 8 December 2026 — A native Windows app that updates itself

### Added
- The Windows app opens the server that you used last. It shows the server screen only if no server is saved.
- If the Windows app cannot reach the server after the page has loaded, it returns to the server screen. The screen says that the server was not reachable, and the server stays in the list.
- In the Windows app, F11 switches full screen, and the full screen button of a call fills the screen. Escape leaves the full screen of a call. Ctrl+Q quits the app.
- The Windows app saves the size and position of its window after each move or resize, not only when it closes.
- The camera settings now show where the background blur runs. The line under the preview says if the camera does the blur (Windows Studio Effects on Windows) or if chalk does it on this computer.

### Changed
- On Windows, chalk is now a native app and no longer an Electron app. The zip is about 50 MB, not about 220 MB, and toasts say chalk. The app now updates itself as the Electron app did. It checks for a new version, verifies it against the release key, and lets you restart from the tray to install it. You can also roll back to the previous version from the tray. The app takes over the server list of the Electron app. After the update you sign in once again, because the browser storage is different.

### Fixed
- In a narrow window, the stop preview button in the voice & video settings no longer runs out of the dialog.
- The window that "pop out all" opens now has the size of its tiles. Before, it could leave black bands above and below them.
- Your own camera video in a popped-out window dropped to about one frame per second while chalk was hidden. It now keeps its full rate. The video that the call sends comes from the same source, so the others in the call probably saw the same drop.
  With voice detection on, the start of what you say could also be cut off in that state.

## v0.14.7 — 5 December 2026 — A call view in direct messages and a scrolling voice chat

### Changed
- The chat in a voice room now scrolls like any other chat, so you can read back through the whole call. It is still deleted for everyone when the last person leaves.

### Added
- In a call in a direct message on desktop, the conversation shows the call with the video. A button in the header switches between the call and the chat. While you read the chat, the call bar shows small video tiles and the picture of your friend.

## v0.14.6 — 5 December 2026 — Calls between friends and ending a temporary room early

### Changed
- In a temporary room, the invite guests button in the header is now a link icon. The owner of the room sees it beside the add member icon.

### Added
- In a direct message with a friend, a call button in the header starts a call. The conversation shows that the call rings, and you can cancel it. Your friend gets a card with accept and decline buttons, and a ring sound. You can turn the ring off in the sound settings.
- The owner of a temporary room can also end it from an end icon in the header, beside the add member and invite guests icons. The icon is red. It asks for the same confirmation as the end room now button in the members panel.
- The owner of a temporary room can end it before its timer runs out. Open the members panel and select end room now. The room and its content are deleted for everyone, guests are disconnected, and their links stop working.
- Channels that are not direct messages and not democratic have an add member button in the header. The button is an icon, a person with a plus. It opens the list of friends to add. If you have no friends left to add, the list has a button that goes to adding a friend.

## v0.14.5 — 4 December 2026 — A bottom bar for the phone

### Changed
- On the phone, the conversation list has a bar at the bottom with chats, voice, park, threads, remind, and more. Threads and reminders show counts. Filter, add a friend, and new channel moved into more. The row of icons at the top of the list is gone.
- On the phone, voice rooms have their own voice tab in the bottom bar. While someone is in a room, the tab shows a blinking red dot and the number of people. Voice rooms no longer sit in the chats list, and a filter still finds them. The tab shows only if you have a voice room.
- On the phone, an open conversation uses the whole screen height. The top bar with the chalk name and your user menu is hidden there. A small dot in the conversation bar shows when the connection is down. The back and search buttons lose their frames, and the text sits a little further from the edge.

### Fixed
- On the phone, message text no longer shows above the channel bar while you scroll a channel.

## v0.14.4 — 3 December 2026 — More room in the sidebar and the phone bars

### Changed
- The parking lot, the threads entry, and the reminders entry now sit in one bar at the top of the sidebar. The bar shows counts, so the lists below it get more room. A line at the bottom of a button shows that it needs you now.
- On the phone, the conversations bar and the bar at the top of a chat take less height, so the screen shows more of the list and of the conversation. The buttons keep their size.

## v0.14.3 — 3 December 2026 — The native Mac app arrives

### Fixed
- Release v0.14.2 did not carry the native Mac app, so an installed Mac app stayed on the Electron app. This release brings the native Mac app that v0.14.2 described.

## v0.14.2 — 3 December 2026 — A native Mac app

### Added
- A native Mac app. It opens without right-click and Open, because it is signed with a Developer ID and notarized by Apple. It needs macOS 26 or later. A close hides the window, and calls and messages continue. A menu bar item shows a count and has Open chalk, Switch Server…, the update entries, and Quit chalk. Notification Center shows your chalk notifications, and a click opens the channel. The Dock shows the count of unread items. Away detection, print, spell check, zoom, downloads, file upload, camera, microphone, and screen share work. The app updates itself and can roll back to the previous version. Passkeys do not work in the app. Use a browser for a passkey.

### Changed
- Breaking: The Mac app is now a native app. Electron no longer builds it. It needs macOS 26 or later. An installed Electron app on a Mac updates to it by itself. If the Mac app has no servers yet, it takes over the servers of the Electron app, so you do not type the address again. Then sign in once again with your password and authenticator code. Allow camera, microphone, and notifications again. Local settings of that Mac, such as sound and theme choices, start fresh. The pinned contact identities also start fresh. To go back to the Electron app once, select Roll Back to the Previous Version… in the chalk menu.
- iOS app: passkey buttons now give way to a note that passkeys work only in a browser. Before, the app showed "passkey creation was cancelled."

### Fixed
- iOS app: the app checks that an address is a chalk server before it saves it. A wrong address no longer leaves you stuck, also after you restart the app.

## v0.14.1 — 1 December 2026 — Your place in a chat, and a feed that no longer skips

### Changed
- A phone turned sideways now keeps the phone layout and your place. With the keyboard open, the headers hide, so you can type and send.

### Fixed
- iOS and phone: when you scroll back through a conversation, chalk no longer skips messages. Older messages join when you stop scrolling.
- In a chat at the newest message, pictures that load while you touch or scroll no longer leave you above it. Chalk also no longer reopens above it. New messages come into view at once on a touch screen.
- iOS app: a page that stops while the app is in the background now reloads when you return. Before, the app reloaded it at once and without a limit. If the page stops three times in 60 seconds, the app shows the server screen with a message. While the page comes back, the screen keeps the background color of your theme.
- On a phone, chalk now opens the conversation and the row where you were after the page restarts. It forgets this place when you open the list, park, or sign out, and after 24 hours.
- iOS app: a tap on a notification that starts the app, or that comes while the page loads, now opens its chat. Before, the tap was lost.

## v0.14.0 — 29 November 2026 — Calls in the iOS app, and a stricter connection to your server

### Added
- In the voice settings, under "calls", you can now copy a call report, also on a phone. Before, only the call panel of the desktop layout had the report.
- The call report and the debug view of a call now show the codec and the size of each stream.
- The call report holds the network addresses of the people in the call, so give it only to someone you trust.
- iOS app: calls now run in the app itself. You need the new version of the app.
- iOS app: your voice stays clear for the others while the app is in the background.
- iOS app: a picture-in-picture window shows the other person or a shared screen when you leave the app.
- iOS app: the new call screen has a grid, pages, and a large view.
- iOS app: the background blur and the microphone modes work in these calls. A hold button gives push to talk and push to mute.
- iOS app: a call comes back after a lost connection or a crash of the page.
- iOS app: the app has a list of the licenses of its libraries.
- iOS app: if the server has an older version, the app makes calls in the page, as before.

### Fixed
- If you reload the page during a voice call, the page now joins the call again. Before, the page forgot the call at each load.
- On a phone, if the connection came back slowly in the background, the page could show "offline" until you opened the app again or reloaded the page. The page now connects again.

### Changed
- If the browser cannot read the stored key of your server, chalk now waits and tries again. It does not connect without the key. In a browser that blocks all site storage, chalk does not connect.
- The desktop app offers an update only when the desktop app changed. Before, it offered an update at each server release.
- iOS app: you cannot share the screen from the app in these calls. iOS controls the choice of microphone and the input volume.

## v0.13.1 — 29 November 2026 — Account security fixes, and more than one server in the iOS app

### Added
- The iOS app remembers more than one server. If it knows several, it shows them at start, most recent first. Select a server to open it, or select × to forget it. If it knows one server, it opens that server directly.
- In the iOS app, the user menu has a new item, **switch server**. It opens the list of servers, where you can pick another server or add one.

### Changed
- The sign-in, sign-up, and recovery screens show the server that you sign in to. In the iOS app, the same line has a **switch server** link.
- The iOS app no longer has a setting in the iOS Settings to choose the server at the next start. Use **switch server** in the user menu instead.

### Fixed
- Update the server now. In some cases, an account could act as another account on an open connection. A device id now stays with its account. If a browser holds the device id of another account, the page reloads once and gets a new id.
- A stolen session could replace the identity of its account, and then receive new channel keys. The server now refuses to replace an identity.
- A person whose key changed gets no new channel keys until you confirm them in the members panel. The channel shows a warning for them.
- A call refuses a person whose key changed until you confirm them in the members panel.
- If production runs a release older than the review instance support, `chalkctl review init` now says to update production first and how to recover. Before, it showed only a database error.
- After `chalkctl review remove`, a new `chalkctl review init` no longer fails because the review network is missing.

## v0.13.0 — 16 November 2026 — A demo server for app review, and new autumn scenes

### Added
- `chalkctl review` runs a separate demo instance for app review, on its own hostname. A reviewer signs in to it with a username and a password and no TOTP code. You can turn the instance on and off, and production keeps its TOTP step.

### Changed
- From 16 to 22 November, the Chalk scene has five new autumn nods in place of four old ones. The new scenes nod to The Lord of the Rings, Peanuts, Stargate SG-1, Star Trek: Deep Space Nine, and Futurama. The Thing in the Fog, The Duel in the Garden, and The Vineyard stay. All eight scenes are now nods to films and series, and none is a nod to a game.

## v0.12.6 — 16 November 2026 — The iOS app badge, and notifications in the background

The changes below are only in the chalk iOS app. They reach the app with a server update. You need no app update.

### Changed
- If the server has no server identity key, the push settings in the iOS app now say that push needs the sealed connection. Before, they said "not available".

### Fixed
- In the iOS app, the badge on the app icon now follows the number of unread messages. Before, a notification set the badge and it never cleared. Now the badge clears when you read the messages.
- In the iOS app, notifications now arrive while the app is in the background. Before, they arrived only if you had closed the app. The app shows you as away when it goes to the background, if your presence is automatic. A presence that you set yourself wins. While you are online on another device, such as a desktop, the phone still gets no notification.
- In the iOS app, a notification showed only "New notification" and not the sender and channel after the push keys of the app changed. The app now sends its current keys to the server each time it connects.

## v0.12.5 — 16 November 2026 — Groundwork for the iOS app, and the phone keyboard

### Added
- A native chalk app for iPhone and iPad is in preparation. It is not available yet.
- `chalkctl push apns set` stores the Apple key for push notifications to the chalk iOS app, and `chalkctl push apns clear --yes` removes it. `chalkctl push status` shows the state. The key stays through `init --force`, `update`, and a restore.

### Changed
- During a voice call, chalk now mutes your microphone and turns your camera off when the phone takes the microphone, for example for a phone call. After the phone call you stay muted until you unmute.

### Fixed
- On a phone, the keyboard no longer covers the fields while you sign up or log in. The screen scrolls, and the field that you type in stays visible.

## v0.12.4 — 15 November 2026 — Push notifications for chat messages on iPhone and iPad

### Fixed
- Push notifications for chat messages to an iPhone or iPad failed, because Apple refused a header of the push. The server now sends that header in a form that Apple accepts.

## v0.12.3 — 15 November 2026 — The reason for a rejected push in the server log

### Changed
- When a push service rejects a push notification, the server log now shows the reason that the service gives.

## v0.12.2 — 15 November 2026 — Message reminders, and IPv4-only outbound traffic

### Added
- You can set a reminder on any message, your own or from another user. Open the menu of the message and choose "remind me...". Pick this evening, tomorrow morning, tomorrow evening, this weekend, next Monday, or a date and time. A clock mark shows on the message while the reminder is pending.
- When a reminder becomes due, the reminders entry in the sidebar and the reminders button on a phone show a dot. The reminder shows as due at the top of the reminders list, and the clock mark leaves the message. A due reminder also counts in the number in the tab title and on the app badge. A reminder that became due while chalk was closed shows this way when you open chalk.
- A reminder that becomes due while chalk is open plays the notification sound and blinks the tab title. It also shows a desktop notification with the channel and the start of the message. Click the notification to jump to the message. The notification closes when you mark the reminder done or snooze it, on any of your devices. "Reminders" has its own row in the notification settings. Do-not-disturb and the privacy screen silence it as they silence other notifications. If chalk is closed, see the next entry.
- If you turned on push notifications, a reminder that becomes due while chalk is closed gives a notification. It shows no message text. Click it to open chalk at the message. Without push notifications, a reminder waits until you open chalk.
- The reminders list shows all your reminders with the message, the channel, and the due time. On a desktop, open it from the "reminders" row in the sidebar. On a phone, tap the reminders button at the top of the conversation list. For each reminder you can show the message, snooze it, or mark it done. Your reminders sync across your devices, and the server cannot read them.
- If the IPv6 of your server does not work, chalk can use IPv4 only for push notifications, link previews, and GIF search. Set `CHALK_OUTBOUND_IPV4_ONLY=true` in the server env file and restart chalkd. `chalkctl init --ipv4-only` sets it on a new deployment. Mail from the server does not obey this setting.

## v0.12.1 — 15 November 2026 — Push notifications and a reworked phone layout

### Added
- `chalkctl` now creates a web push key for your deployment and has a `chalkctl push` command to show, turn on, turn off, and replace it. A fresh `chalkctl init` turns push on. `chalkctl update` leaves push off until you run `chalkctl push enable`.
- You can turn on push notifications for each device in Settings, under notifications. Choose direct messages or all messages. A push arrives when you are away or offline in chalk. It names the sender and the channel, and never shows the message. A tap on the notification opens that chat, also when chalk was closed. On an iPhone or iPad, add chalk to the Home Screen first. The server administrator must turn push on with `chalkctl push enable`.

### Changed
- On a phone, the message field now uses the full width and grows as you type. The tools and the send button sit in a row beneath it.
- On a phone, consecutive messages from one person within five minutes now show the name and the time only once. A long press on a message shows its time. Message text is slightly larger.
- On a phone, the conversation list has taller rows. The name of a conversation with unread messages is bold. The unread mark sits under the time, so all times line up. A row shows a shade while you press it.
- On a phone, the friends, voice, and hidden rows show an arrow that turns when the section opens. An open section fades in. The unread mark on those rows sits at the right edge.
- On a phone, a long username no longer breaks the top bar onto two lines. The bar shortens the name. The conversation header shows search as an icon. All its buttons have the same size. A long channel name no longer pushes them off the screen.
- On a phone, the Parking Lot shows a small chalk mark. Before, the mark filled half the screen.
- On a phone, opening a conversation and going back to the list now slide briefly. A swipe back does not slide a second time. The slide is off when the phone asks for reduced motion.
- On a phone, the top of the conversation list now shows up to two lines of friend names with their status, online first. The list shows at least eight friends when you have them, and it shortens long names. Tap a name to open the chat. Tap the count at the right, for example "5/9", for the full list.
- On a phone, the filter button in the conversation list now opens a filter. The filter has a name field and buttons for all, unread, mentions, channels, DMs, and voice. While the filter is open, the list shows only conversations.
- On a phone, the Parking Lot and the threads are now buttons at the top of the conversation list. They sit next to filter, add a friend, and new channel. Every button has an icon. The list gains the room of two rows.
- On a phone, a direct conversation in the list now shows the name of the friend with no "@". The status dot at the left of the row marks it.

### Fixed
- On a phone, the conversation filter now finds a channel by its full name and by its short name. A match among hidden conversations now shows instead of "no matches".
- After a short connection loss during a call, chalk keeps the microphone and the camera. An iPhone does not ask for permission again when the app returns from the background.

## v0.12.0 — 14 November 2026 — The phone around the conversation list, with a call bar and a call view

### Added
- When you return to chalk after it was in the background, chalk checks the connection and catches up at once. This holds on a phone and on a laptop that slept. Before, old messages could show until the connection timed out. This is not yet checked on a phone.
- On a phone, a call now has a bar above the message box on every screen. The bar has mute and leave buttons.
- On a phone, a tap on the call bar opens a full-screen call view with everyone in the call and large controls.
- In the phone call view, a tap on a person opens a sheet with their volume and a mute for you only.
- On a phone, chalk asks the browser to keep the screen on during a call. This is not yet checked on a phone.
- On a phone, chalk shows the call on the lock screen with buttons for the microphone, the camera, and hang up. A phone shows only the buttons it supports. This is not yet checked on a phone.
- On a phone, a long press on a conversation in the list opens a menu. The menu changes its notifications, hides it or shows it again, and moves it to a group. As the owner, you can also rename it.
- On a phone, a flip button in the call view switches between the front and the back camera while your camera is on. The back camera is not mirrored.
- On an iPhone or an iPad, the call view says that the call pauses while chalk is in the background.

### Changed
- On a phone, a tap on a voice room opens the call view and asks you to tap join. Before, a tap joined the call.
- On a phone, back or a swipe down on the top of the call view returns you to where you were. The call continues until you tap leave.
- On a phone, chalk now always opens on the conversation list. The menu button, the slide-in channel list, and the Zuckermode setting are gone.
- On a phone, the system back button or back gesture now closes the open panel or thread first. Then it returns from a conversation to the list. Before, it left chalk. The list keeps its place, its filter, and its open sections when you come back.
- On a phone, the buttons in the header, the conversation header, the message box, and dialogs are larger and easier to tap.
- On a phone, grey secondary text such as times and previews is easier to read.
- On a phone, pulling down on a screen no longer reloads chalk.
- On Android, chalk now asks the browser to shrink the page when the keyboard opens, so the message box stays above the keyboard.

## v0.11.3 — 9 November 2026 — Autumn nods and more off-season scenes while chalk is in focus

### Added
- From 16 to 22 November, the Chalk scene is one of seven small animated autumn nods to films, series, and games. Each one shows a famous moment.

### Changed
- On days outside a season, the Chalk scene now shows up to two times from 08:00 to 12:00. It also shows up to two times from 16:00 to midnight. Two scenes are at least 20 minutes apart. It shows only while the Chalk window is in focus. If a scene is due while you are in another window, it plays within seconds of your return.

## v0.11.2 — 8 November 2026 — Film and series nods for the winter seasons and Black Week

### Added
- From 1 December to 26 December, the Chalk scene is one of seven small animated nods to Christmas films and series. Each one shows a famous moment.
- On 31 December and 1 January, the Chalk scene is one of seven small animated New Year scenes. Six are nods to films, series, and a game, and one is a plain fireworks show.
- From 2 January to 7 February, the Chalk scene is one of eight small animated winter nods to films and series. Each one shows a famous moment in snow or ice.
- In Black Week, the Chalk scene is one of nine small animated nods to films, series, and a game. Black Week runs from the Monday before Black Friday to Cyber Monday. Each scene shows a famous moment about money or a sale, with short words and prices such as a sale sign.

### Changed
- Late autumn now runs from 16 November to 22 November. Black Week takes its days in some years. From 6 November to 15 November no season runs.
- The season calendar changed. Christmas runs from 1 December to 26 December. From 27 December to 30 December no season runs, so the scene is one of the ten scenes for days outside a season. New Year runs on 31 December and 1 January. Winterfest runs from 2 January to 7 February.
- On the evening of 24 December, from 20:00 to 05:00, the scene stays up. It shows all seven Christmas scenes in turn.
- A seasonal scene now stays on one scene for the whole visit and does not switch partway. The next visit shows a different scene.
- On days outside a season, the Chalk scene shows at most twice a day. It shows once from 08:00 to 12:00 and once from 16:00 to midnight.
- On days outside a season, the Chalk scene is now one of ten small animated nods to films and series, and each one shows a famous moment.
- Flair animations now move in short bursts with long pauses between them, and they stop while chalk is in the background. They use much less processor time.

## v0.11.1 — 8 November 2026 — Chaos mode for the channel list and calmer theme colors

### Added
- On desktop, chaos mode lists all text channels in one list, newest activity on top, also when groups are on. It is on by default. To get the groups back, turn it off in settings under channel list. Each channel shows its group as a small tag at the end of its row. When space is short, the tag shortens before the channel name does.

### Changed
- In the default green theme, text is now a greener tone and no longer mint. Channel names no longer look cyan. Unread names stay the brighter green.
- The exchalk theme now uses a cool charcoal palette and no longer uses true black. Borders are now visible against panels. The selected channel shows a blue fill and a blue edge. Hover has its own fill. Blue marks only the selected channel, keyboard focus, and some interactive highlights.

## v0.11.0 — 8 November 2026 — One consistent look across the sidebar, the composer and the voice room

### Changed
- The tools of the message bar sit in one toolbar of thin icons. The field shows a clear accent edge when it has focus. The send button shows an arrow.
- The icons in the sidebar and in the channel header now share one style, size, and line weight. This includes the text channel, voice room, parking lot, lock, and the crown and ballot box of the channel mode. The crown and the ballot box use the accent color of your theme. The text and voice icons use one color.
- In a voice room, an empty scratchpad now shows a short explanation. Once it has text, a one-line reminder replaces the paragraph that was always there. The marks for muted, deafened, camera on, and sharing a screen on people are now icons.
- In a voice room, people without a camera now show as compact cards with their picture, name, and volume. Before, they showed as large empty video boxes. Cameras show as video tiles above the cards, and a screen share still takes the main area.
- In a voice room, every participant stays visible at any window size. Before, tiles and cards could be cut off. The camera tiles shrink to leave room for the cards and the scratchpad. Small tiles keep the name. The scratchpad reminder shares the row of the call controls.
- The default green theme is softer. The background is near-black, the text is mint, and the unread green is the accent. Buttons, inputs, and rows have rounder corners in every theme except LCARS.
- The marker for unread messages is now a small filled envelope in the colors of your theme. It no longer looks like an online dot. The envelope glows for a mention. It sits at the right edge of the row. In the two-column friend list, the envelopes of a column line up. An unread message no longer cuts off a long friend name.
- The call buttons in the column beside the sidebar are larger, and leave is now a red hang-up button. The green border on a person's picture alone shows who is talking, and the extra green dot is gone.
- The light in front of a busy voice room and beside the chalk logo now says LIVE instead of REC, because chalk records nothing.
- The sidebar sits on its own slightly raised surface, and the divider lines between its sections are gone. Channel rows are a little more compact. A hovered or selected row stands clear of the column edge. The channel header is a raised band too.
- The selected channel is a rounded, filled row with a thin outline in every theme. The name of a channel with unread messages is bold.
- On a desktop, the tools of the message box sit in one row beside the field, with matching icons. The send button is filled in the accent color of your theme when there is something to send. On a phone, the composer is unchanged.
- An empty channel shows the chalk mark in the colors of your theme, a short title, and a hint that names the channel. Before, it showed one line of italic text. The screen for no open channel looks the same.

### Fixed
- An idle chalk on the parking screen no longer keeps the processor and graphics busy. The chalk mark on that screen now stands still.
- Keyboard focus shows a clear ring on every button and field, including the composer tools, send, and the call buttons.
- Screen sharing from the call buttons beside the sidebar is now highlighted, like mute and camera-off.
- The hover of a danger button and the weakest password-strength label had no color. They are red now. The delete item in the message menu and the remove and leave actions in the member list follow the red of your theme.
- Buttons and the add-friend list in the member panel show a highlight when the pointer is over them. Some of them showed none before.
- In themes other than the default green, the presence menu, the verify buttons, and the reshare button showed a green highlight under the pointer. They now use your theme colors.
- With **show profile pictures in the roster** on, the pictures beside friends' names flickered when you switched channels. The names also jumped. This no longer happens.
- In the solarized-dark theme, the people cards and their volume sliders in a voice room blended into the call panel. They now stand out from it.
- In the warmwhite theme, the unread envelope was invisible in the dark sidebar. It shows now.

---

## v0.10.3 — 8 November 2026 — A camcorder record light for voice rooms

### Changed
- A voice room that has people in it shows a red dot and the word REC in front of its name. It looks like the record light of a camcorder. While you are in a voice room, the same light shows beside the chalk logo. A click on it takes you back to the room. The row of the room you are in then shows its speaker symbol.

---

## v0.10.2 — 8 November 2026 — Every call control in the column beside the sidebar, and a friends list that takes less room

### Added
- If the longest friend name fits half the sidebar, the friends list shows in two columns. If it does not fit, the list stays in one column. To turn the columns off, clear **show friends in two columns** under appearance in the settings. The device keeps the choice.

### Changed
- A voice room that has people in it shows a light in front of its name. The light now blinks on and off like the record light of a camera. It no longer fades.
- Friend rows in the sidebar take less vertical space. A list of friends now leaves more room for the channels.
- In a call on a desktop, the column left of the sidebar shows the call timer at the top. At the bottom it has every call control and the leave button, always in view. The bar under the channel list and the box at its bottom are gone, and the channel list runs to the bottom of the window. A click on the timer takes you back to the call room. The column shows the people only while the call room is not on screen. The phone keeps its bar.
- A tile in the call column shows the first letter of the name until the picture loads, so it is never blank.

---

## v0.10.1 — 7 November 2026 — A call rail beside the sidebar, and channels sorted by the newest message

### Added
- In a call on a desktop, a narrow column of small tiles shows left of the sidebar. It has one tile for each person and one for each screen share. A tile shows the picture or the first letter of the name, and a ring shows who speaks. A badge shows if the person is muted, deafened, or sharing a screen. If the call room is not the channel on screen, a tile plays the video of the camera. A click on a tile takes you back to the call room. If the call has many people, the column scrolls. A phone does not show the column.

### Changed
- In the sidebar, a voice room that has people in it shows a slow blinking red light in front of its name, in place of the speaker icon. The count of people stays at the end of the row. An empty room keeps the speaker icon. If your system asks for reduced motion, the light does not blink.
- The voice bar at the bottom of the sidebar is one row. It shows the room name, how long the call lasts, and the leave button. The small camera picture and the "voice connected" line are gone. The channel list keeps more room.
- The sidebar no longer lists the names under each voice room. The count of people stays. If you rest the mouse pointer on a voice room, a card lists the people. You can also move to the room with the keyboard. The card shows icons for muted, deafened, camera, and screen. The card shows 12 people and then how many more. The classic phone layout shows the count only.
- Channels in a group now sort by the newest message first. Before, they sorted by the date they were made. If you chose "when they were made" in the settings, you keep it. Otherwise, you can choose it again in the settings.
- While the mouse pointer is over the channel list, the channels stay in place. Before, a channel could move away under the pointer when a new message came. The order updates when the pointer leaves. A group that you sorted by hand is not held.

---

## v0.10.0 — 2 November 2026 — A seasonal scene in the top bar, all year round

### Changed
- The seasonal visitor is now an animated scene in the middle of the top bar. The figures and the glow along the window edge are gone. The scene follows eight seasons. It comes up to 16 times a day on one device. At most 10 of those visits start before 18:00, so the evening has more. A visit lasts 45 to 75 seconds. The first visit of a day comes a few seconds after the page loads. A later visit comes 1 to 2 hours after the one before, or 20 to 40 minutes after it in the evening. Before, the figure came back every minute or so. A reload or a second tab does not bring an extra visit. A tab in the background does not use up a visit. On a phone in zuckermode, the scene shows in a row at the top of the conversation list. The row goes away when the scene ends. The classic phone layout shows no scene. The same device switch and server switch turn it off.
- The scene shows the name of the season on a small sign, and it shows CHALK between the seasons. The sign is high, so the walkers run under it.
- Each scene has a sky, and it shows the details of its season. Examples are stars and a moon at night, a low sun at sunrise and sunset, bare trees in autumn, snow and ice in winter, and smoke from a chimney.
- Between the seasons, chalk shows its own five neutral scenes. The seasons have breaks of three weeks between them. Each season has five scenes, and a scene gives way to the next one every 35 seconds.
- On the evening of 24 December and on New Year's Eve, the scene stays up without a break from 20:00 to 05:00. Those hours do not count as visits. On a phone in zuckermode, the row at the top of the conversation list stays open in those hours. The classic phone layout shows no scene.

---

## v0.9.2 — 1 November 2026 — Temporary rooms for guests, no uninvited calls, and a phone that keeps its place

### Added
- A + on the voice section of the sidebar opens a temporary room with one name. The room lives for 8 hours. The guest links dialog opens right after you create it.
- A temporary room that you created has an "invite guests" button in its header.
- The create dialog offers 8 hours as a lifetime for a temporary room.

### Changed
- You can open a temporary room without another member, so you can talk to guests only. Every other channel still needs at least one member.

### Fixed
- On a phone, if you open a conversation for the second time, the view now stays on the newest message until you scroll. Before, the view sometimes stayed at the top of the recent messages, with the newest messages below the screen.
- The create dialog and the guest links dialog no longer close when a click lands outside them. An example is the end of a drag that selects the link. Before, any click outside closed them.
- Opening the app no longer joins the newest voice room by itself. A room joins when you pick it. Before, every start on a phone joined the call of the voice room created last.

---

## v0.9.1 — 1 November 2026 — Guest rooms read right again, and quick switches on a phone land on new messages

### Fixed
- On a phone, you can switch quickly from one conversation to another and back. Before, the view could stay on the messages it showed before, and the new messages were below the screen. It now lands on the new messages, or on the "new messages" line if some are unread.
- A guest in a temporary voice room reads the messages of members as text again. Before, garbage characters surrounded the text of each message from a member.
- A guest sees their own line in the scratchpad right after they send it. Before, the line was missing until the page connected again.

---

## v0.9.0 — 31 October 2026 — Ten seasonal figures, a winter season, and phone conversations that land on new messages

### Added
- The Halloween visitor is now one of ten figures, and a different one comes each time. The figures include a pumpkin, a ghost, a witch's hat, a black cat, and a bat. They are cut from a single icon set.
- From 1 December to 6 January, a winter season brings ten winter figures, among them a snowman, an arctic fox, and a pair of mittens. On 23 to 25 December only, an ice-blue glow also runs along the edge of the window.
- On Halloween night, from 18:00 to 03:00 by the clock of the viewer, every video tile in a call has a green frame. The frame also shows in popped-out windows and on the board.

### Changed
- The seasonal visitor now appears beside the chalk name at the top of the window, and no longer in the bottom corner of the conversation.

### Fixed
- On the light themes (light, snazzy-light, warmwhite, vscode-light, and catppuccin-latte), the green glow along the window edge was too pale to see while the ghost was out. The glow now uses a darker, denser green on these themes.
- On a phone, you can leave the app in the background and open a conversation again. It now lands on the messages that arrived in the meantime. If some of them are unread, it lands on the "new messages" line. Before, it landed on the last message that the conversation showed before, and the new messages were below the screen.

---

## v0.8.27 — 31 October 2026 — A ghost for Halloween, with a server-wide switch

### Added
- Around Halloween (24 October to 1 November), a small ghost now visits the bottom corner of the conversation from time to time. It is on by default. To turn it off on one device, clear the check box under settings, appearance, seasonal. While the ghost is out, a faint green glow also runs along the edge of the window. Other seasons will follow.
- Administrators have a new settings tab in the admin panel. It has a server-wide switch for the seasonal figure.

---

## v0.8.26 — 31 October 2026 — Phone conversations that stay at the new-messages line

### Fixed
- On a phone, a conversation that opens at the "new messages" line now stays
  there when you tap the screen and the reactions, pictures, or previews above
  the line finish loading. Before, the view moved into older messages.
- On a phone, if you jumped to a message from a search or a thread and then went
  back to the list, you can now open that conversation again without a jump to
  that old message.

---

## v0.8.25 — 31 October 2026 — Current toolchain and libraries, sign-in fields that password managers fill, and roster pictures that show sooner

### Changed
- The server image is built with the current Go release (1.27) and the current
  Node runtime again. The previous ones no longer received security fixes.
- The server now ships the current PostgreSQL driver. This closes two security
  issues that the driver authors reported. chalk did not use the affected code
  paths, so it was not exposed.
- The desktop app now runs on Electron 45, which carries Chromium 156.
- The passkey library is current. A passkey from a provider that sends extra
  extension data along with the sign-in keeps working.
- The video background blur runs on the current segmentation runtime.

### Fixed
- Password managers now recognise the username and password fields on the
  sign-in, sign-up, password-change, and recovery screens. They can fill a
  saved login or offer to save a new one. Enter still submits each step.
- If the roster pictures switch is on, the profile picture of a friend now
  shows in the sidebar as soon as the list loads. Before, it showed only after
  you opened the direct message with that friend. A picture still does not
  show for a direct message that you never opened on this device.

---

## v0.8.24 — 13 September 2026 — A typing line that lines up, and a ripple you can turn off

### Added
- The word "typing..." in "alice is typing..." now ripples letter by
  letter for as long as it shows. A new switch in your profile turns the
  ripple off.

### Fixed
- **The typing indicator now aligns with the names in the chat and no longer
  crowds the message box.** On a wide window, its text started under the
  timestamps and sat directly against the message box below it. It now
  starts under the sender's name and keeps a small gap above the box.

## v0.8.23 — 13 September 2026 — Settings in rows, a microphone swap that works, and phone fixes

### Changed
- **The profile settings and the voice & video dialog are easier to scan.**
  Each section is now a bordered card that groups its options. Each option
  sits in its own row, with a switch instead of a checkbox. Each option's
  explanation now has its own line underneath, instead of inside the
  label.

### Fixed
- **A microphone you plug in or pair during a call now takes effect when you
  select it.** Before, the list changed but the call kept the old microphone
  and showed no message. A rejoin (macOS) or an app restart (Windows) was
  necessary. chalk now insists on the device you chose, retries for some
  seconds while a headset connects, and tells you if it still cannot open
  the device, instead of staying on the default without a message. The same
  applies to the microphone test in the settings dialog.
- **On a short window, the channel list stays visible.** Before, a voice
  call's camera preview, or a long friends list, pushed the channel list
  off the sidebar on a small screen. This happened even in an audio-only
  call. Every section now keeps a minimum height. On the shortest windows
  the call preview also shrinks to a short strip, which leaves more room
  for the channel list.
- **On a phone, the on-screen keyboard no longer hides the channel header.**
  Before, a tap into the message box scrolled the whole page up. The
  header, with its back button, left the screen until the keyboard closed.
  The header now stays visible while you type.
- **On a phone, opening the list of voice rooms no longer clips a room's
  row.** Before, a long conversation list left it too little height, and a
  room's row sometimes ended partway through the line.
- **On a phone, you can leave a voice call and find your way back to it.**
  Before, joining a call from the home screen left no way to leave it, and
  no way back to the room from your conversation list. A bar now shows the
  room you are in, the call's length, and a leave button, on both screens.

## v0.8.22 — 12 September 2026 — Videos show a preview and play in the chat

### Added
- **Videos show a preview and play in the chat.** A video sent as an
  attachment now shows a still frame from a second in, with a play badge and
  its length, instead of a bare filename. Click the badge and it plays right
  there, with the usual controls. The preview is made on the sender's device
  before encryption, so the server still sees only ciphertext, as with
  pictures. In a message with several pictures a video takes a tile in the
  grid and plays in the gallery. A file your browser cannot decode says so and
  keeps the download button. Videos sent before this release stay as files.

## v0.8.21 — 12 September 2026 — The call window rests the tiles behind it

### Fixed
- **"Pop out all" now rests the tiles in the main window**, the way a single
  pop-out does: each video that is showing in the call window is replaced by
  a "popped out" mark in the app until the window closes, so the same frames
  are not decoded and painted twice.

## v0.8.20 — 12 September 2026 — The whole call in one window, and a quiet person turned up

### Added
- **"Pop out all" puts the whole call in a window of its own.** A new button
  on the call bar opens one window with every video tile in it, laid out as
  a grid to start. Drag a tile by its name to move it, drag its corner to
  resize it, and click one to bring it to the front, so the shared screen
  can be big and the faces small, or whatever you like. People joining and
  leaving come and go from the window on their own. It sits beside the
  per-tile pop-out, which is still there for one video on its own.
- **Turn a quiet person up past 100%.** The per-person volume sliders on a
  call tile, and the one on a shared screen's sound, now run to 200%. Above
  100% chalk amplifies their audio on your side only, so someone with a soft
  microphone can be heard without asking them to change anything. The slider
  thumb changes colour past 100% so a boost is visible at a glance. Your
  other devices pick the level up through the same synced list.

### Fixed
- **A popped-out video no longer floats above every other window unless you
  ask it to.** In Chrome, Edge and Brave the first pop-out you opened stayed
  on top of everything while the second and third behaved like ordinary
  windows, and on macOS none of them floated. Now every pop-out is an
  ordinary window everywhere. A new box in voice & video settings, under
  calls, brings the floating window back for those who want it. The browser
  hands out one per page, so even then only the first pop-out floats.

### Changed
- **The name colour picker is now a hue strip.** chalk only ever keeps the
  hue of a name colour (the theme supplies the rest, so one colour reads on
  every theme), but the old picker offered a whole square of shades and
  quietly dropped what you chose: pick a pale peach, reopen, and it sat on a
  saturated orange. The strip shows exactly the colours chat can render on
  your theme, with a live preview beside it, and reopens where you left it.

## v0.8.19 — 9 September 2026 — Your own card in the corner

### Added
- **Hover your own name in the top-right corner** to see your picture in your
  frame, the way the roster shows a friend's, so you can see what everyone
  else sees.

### Changed
- **With flair on, the roster's hover card shows a friend's framed picture**
  even when pictures in the roster rows are switched off.

## v0.8.18 — 9 September 2026 — More frames, moving only while you are here

### Added
- **Three more frames for your picture: matrix, frost and gold.** Matrix is
  the terminal green, flickering like phosphor; frost is ice white with a
  slow cold breath; gold is a warm metal ring catching the light. Pick one
  under settings → appearance → flair.

### Changed
- **A frame moves only while its wearer is online.** Around someone who is
  away or offline it rests as a plain ring, so a glowing picture now means
  the person is actually there.
- **The busy-channel flame now sits in front of the channel's name** rather
  than at the row's right edge, so a long name in a narrow sidebar can no
  longer push it out of sight.

## v0.8.17 — 9 September 2026 — Flair, and a note about what's new

### Added
- **Flair, off until you ask for it.** A new switch under settings →
  appearance → flair brings chalk to life on this device: a small flame on
  any channel where more than a few messages land within a few minutes
  (four in four by default, both adjustable), a wave through a friend's name
  in the roster when they come online or send you a direct message, and a
  slow drift across a channel's pinned image. Each effect has its own
  switch under the main one, everything holds still when your system asks
  for reduced motion, and nothing changes unless you turn it on.
- **A frame around your picture.** Pick a ring for your profile picture —
  ember, aurora or pulse — under settings → appearance → flair. It follows
  your account, so everyone who has flair on sees it around your picture in
  the roster, the members list, hover cards and call tiles, and you see
  theirs the same way. The conversation itself stays as it was.
- **A short "what's new" note after an update.** The first time you open
  chalk after it changed, a small note says what is new and where to find
  it. Closing it brings it back next time; ticking "I've read this" puts it
  away for good, on every device. Settings → account → about reopens it any
  time.

### Fixed
- **The "add a picture?" question sometimes never came.** It was being
  cancelled by the channel list settling in the first seconds after a load,
  and once cancelled it did not come back. It now asks, once, as intended,
  after the what's-new note has had its turn.

## v0.8.16 — 7 September 2026 — Your channels, in your order

### Added
- **The channel list is yours to order.** Right-click a group header (or
  long-press it on a phone) for a new menu: sort that group's channels by
  when they were made or by recent activity, move the group up or down among
  the others, or reset it. A channel's own menu grew an **order** row —
  top, up, down, end — and using it puts that group in your order and keeps
  it there.
- **Sort channels by recent activity**, for every group at once, under
  settings → chat → channel list. Channels still come newest-first unless you
  change it, so nothing moves until you ask it to.
- **Drag to reorder, on a desktop.** Drag a channel within its group or across
  into another one, or drag a group header among the groups; a line shows
  where it will land, the list scrolls when you reach its edge, and Escape
  puts it back. Your order follows your account, so it is the same on every
  device you read chalk on.

### Fixed
- In **compact mode**, the date line between days painted over the top of the
  message right below it, clipping its first line. It no longer does.

## v0.8.15 — 7 September 2026 — Day marks, pinned while you scroll back

### Added
- **Scrolling back now tells you which day you are reading.** A thin line with
  the date sits between one day's messages and the next — **today**,
  **yesterday**, the weekday for the rest of the week, then the date — and it
  stays pinned at the top of the conversation while you scroll through that
  day, so you always know where you are without hovering anything. A
  conversation that is all from today shows nothing new, so a channel you are
  reading live looks exactly as it did. If you would rather not have it,
  **settings → chat → show the date between days** turns it off; it is on to
  begin with, and the choice follows your account to your other devices.

## v0.8.14 — 7 September 2026 — Profile pictures, one line tall

### Added
- **Profile pictures, off until you ask for them.** Whether other people's
  pictures appear in a conversation is your choice and starts **off** —
  **settings → appearance → show profile pictures in chat** turns them on for
  you, on this device, and **show profile pictures in the roster** does the
  same for the friends list — two switches, because wanting faces in a list
  you scan is not the same as wanting them down every line of a conversation. Setting a picture and seeing them are separate
  decisions: yours is visible to anyone who has them switched on.
- **Set one** in **settings → account → picture**: choose an
  image, crop it to the square you want, and it appears beside your name in
  the conversation, in the roster and members list, on the card that pops up
  over a name, and in call tiles. **remove** takes it away again.
- It also appears beside your own name in the top-right corner, so you can
  see what everyone else sees.
- You can use a picture as it is or crop it first — the cropper offers
  **use picture** when you have not drawn a box.
- **There is no default picture** — someone who has not set one shows nothing,
  as before. chalk invites you to add one exactly once, the first time you are
  in a conversation without one, and never asks again whichever way you
  answer — including on your other devices.
- It is drawn at exactly one line of text and changes nothing about how the
  conversation is spaced — no row is taller than it was, and a channel where
  nobody has set a picture looks exactly as it did.
- Your picture is encrypted like everything else you send, and the encryption
  is per channel: only people in a channel with you can see it, and the server
  storing it cannot. That is also why setting one takes a moment — it sends a
  small copy to each channel you are in — and why someone you share no channel
  with sees no picture of you.

---

## v0.8.13 — 6 September 2026 — Channel images, and an editor to frame them

### Added
- **A channel can carry a picture.** The owner of a channel can pin an image
  under its name — box art for the game the room is about, a poster, a map —
  and everyone in the channel sees it at the top of the conversation, where it
  stays put as the messages scroll. Set it from the channel's right-click menu
  in the sidebar (**image → set**), replace it there, and **clear** takes it
  away again. The picture is encrypted like everything else you send: the
  server stores it and cannot see it.
- It is drawn as a short band rather than a full-size picture, so it costs
  little of the conversation; click it to see the whole image. If you would
  rather not have it at all, **settings → appearance → show channel images**
  turns it off — that setting is per device, so it can be on at your desk and
  off on your phone.
- **An editor for how the picture sits.** Picking an image opens a preview of
  the real band with the controls under it, and nothing is pinned until you
  say so. **shape** is *fill* (crop it to span the whole width, right for a
  wide screenshot) or *fit* (show the whole picture, right for a poster or box
  art, which cropping would reduce to a strip of nothing). **height** makes
  the band short, normal or tall for everyone in the channel. **zoom** moves
  in, and you can **drag the picture** in the preview to choose which part
  stays in frame. A fitted picture also chooses what fills the space beside
  it: an even wash of its own colours, a soft blur of itself, or plain
  background. Come back to any of it later with **image → edit** in the
  channel menu.
- **A cropper.** The editor can cut away part of the picture before it is
  pinned: **crop** shows the whole image, you drag a box over what to keep,
  and everything outside it is discarded. **revert** puts back the picture it
  replaced as long as the editor is still open. Cropping first and framing
  afterwards is usually the shortest way to a header that looks right.
- **A shape for box art and posters.** A picture taller than it is wide has
  no good showing in a band twelve times wider than it is tall — cropped it
  is a strip of its middle, centred it is a thumbnail. **poster** puts the
  art at full height at one end with its colours across the rest, the way a
  storefront shows a game, and **tall** gives it the room to be read.

---

## v0.8.12 — 5 September 2026 — New default sounds, and the old synthesizer as a theme

### Changed
- **New notification sounds by default.** chalk now opens with **arcade** — a
  set of short, bright cabinet bleeps, from the MIT-licensed
  [uisfx](https://github.com/romainsimon/uisfx) pack, with thanks to its
  author. It replaces the old *chalk* board-scrape theme, which has left the
  picker; if that is the sound you want, **chalk classic** below is it. Any
  other theme you had chosen is untouched.

### Added
- **The old notification sounds are back, as a theme.** Before chalk had sound
  themes it made every notification itself — noise swept through a filter, a
  dry stick-slip rasp, and no pitch anywhere, so that a message sounded like a
  stroke of chalk on a board rather than a beep. Choosing **chalk classic** in
  profile → notifications plays exactly those sounds again, at the same
  loudness as the other themes.

---

## v0.8.11 — 5 September 2026 — Pictures that page and zoom, and the deafened badge

### Added
- **The room can see when you have deafened yourself.** Deafening silences
  everyone and mutes you, but until now the others only saw the mute — which
  looks like someone listening quietly, so people kept talking to you. A
  deafened person's tile now carries a **D** instead of the usual **M**, and
  hovering it says they cannot hear the room. The silencing itself is still
  entirely on your own machine.
- **Opened photos now step from one to the next, and zoom in.** When somebody
  sends several pictures at once, opening one gives you the whole set: arrows
  on either side, the left and right keys, a swipe on a phone, and a "3 / 5"
  count so you know where you are — including the pictures still hidden behind
  the "+2" on the grid, which you can now reach without expanding it first.
  Any opened picture also zooms: scroll or double-click with a mouse, pinch on
  a phone, then drag to move around inside it. Double-click again, or zoom all
  the way out, to fit it back to the screen. Swiping right still leaves.

### Fixed
- **A busy scratchpad no longer squeezes the call.** In a voice room the
  video shrank as notes piled up under it: with a call full of people the
  bottom row of faces was cut in half and the mute and leave buttons ended
  up drawn across somebody's picture. The call now keeps its size whatever
  is typed below it, and the scratchpad takes the room that is left — which
  is all it ever showed, since its older lines scroll away regardless.

## v0.8.10 — 29 August 2026 — Using the computer keeps you online

### Changed
- **Using the computer keeps you online, even with chalk out of sight.** The
  desktop app in the tray or minimized behind a game used to flip you to
  away after six minutes, although it could see you typing the whole time.
  Now, wherever chalk can tell that you are active on the machine — the
  desktop app, or Chrome, Edge and Brave with the away detection allowed —
  that wins over the window being hidden; you go away when the machine goes
  quiet or locks, not when chalk leaves the screen. Firefox and Safari, which
  cannot see activity outside the tab, behave as before.

### Fixed
- **The release image builds again.** v0.8.9's build hung for hours in the
  arm64 half of the container image and never published. The image is now
  cross-compiled instead of built under emulation, and a build that stalls
  fails after half an hour instead of sitting there.

## v0.8.9 — 29 August 2026 — Pop-outs on any screen, and a resting tile

*Never published: its release build hung and was cancelled twice. Everything
listed here shipped in v0.8.10.*

### Changed
- **A popped-out tile rests in the app.** While a face or a shared screen is
  showing in its own window, its tile in the call no longer plays the same
  video a second time: it shows the person's initial and says "popped out"
  until the window is closed, from either side.

### Fixed
- **A popped-out video can live on a second screen.** In the desktop app
  the pop-out window was tied to the main window, so on a Mac dragging it
  to another display snapped it straight back. It is now a window of its
  own: put it wherever you like, and it stays there.

## v0.8.8 — 29 August 2026 — Quoting a message, and desktop pop-outs

### Added
- **Quote a message you are answering.** The row menu has a new "quote": it
  drops the message into your message box as indented lines under
  "alice wrote:", with the cursor waiting on a blank line below, so the answer
  arrives with the question attached. It is ordinary text — you can edit it,
  trim it to the sentence you actually mean, or delete it before sending. A
  long message is shortened with a "…" so there is still room to reply. Inside
  a thread the quote goes to the thread's reply box.
- **Quoted lines can now read as a quote.** With nano markdown on (settings →
  chat), any run of lines starting with `>` renders indented behind a rule,
  and quoting a quote nests. As with the rest of nano markdown this is your
  setting alone: leave it off and you see the plain `>` characters, which read
  as a quote anyway, and nothing you send is ever changed by it.

### Fixed
- **Popping a video out in the desktop app works again.** Clicking "popout"
  on a call tile used to freeze the whole app: the desktop shell has no
  floating picture-in-picture window, chalk asked for one anyway and never
  got an answer. The shell now says so up front, and the tile opens in an
  ordinary window of its own — shaped like the video and placed where chalk
  asked, instead of one fixed portrait window for everything.

## v0.8.7 — 26 August 2026 — Desktop presence after sleep

### Fixed
- **The desktop app no longer stays "away" after the Mac sleeps.** The
  shell treated one report of a locked screen as permanent until an
  unlock event arrived, and after sleep (or a screensaver with no
  password) that event never came, so no amount of typing brought you
  back online. The lock is now re-read every time, and a lock the OS
  still reports while you are visibly typing is ignored as stale.

## v0.8.6 — 25 August 2026 — Channel rename, short names and clearer groups

### Added
- **Channels can be renamed.** The channel's owner right-clicks (or
  long-presses) it in the sidebar and edits the name in place; everyone in
  the channel sees the new name at once, history and keys untouched. Not
  for DMs (they are named after the other person), and not yet in
  democratic channels, where a rename would need a vote that does not
  exist yet.
- **Channels have an optional short name** — up to ten characters, set
  when creating a channel or later by its owner from the same menu. In
  settings → chat → channel list you choose whether your sidebar (and the
  phone's conversation list) shows full names or short ones; channels
  without a short name show their full name either way, the channel
  header always does, and the sidebar filter finds a channel by either.

### Changed
- **Channel groups are easier to tell apart.** Each group in the sidebar
  now sits under its own heading with space and a thin rule above it, and
  the channels inside step in beneath it, so four groups no longer read
  as one long list.

---

## v0.8.5 — 25 August 2026 — The Windows desktop build, second attempt

### Fixed
- **The Windows desktop app is now built.** v0.8.4 got past the `tar`
  problem and then stopped on a test that checked a Unix execute bit —
  which NTFS does not have. The check is now Linux/macOS-only; nothing in
  the app itself changed.

---

## v0.8.4 — 25 August 2026 — The Windows desktop build

### Fixed
- **The Windows desktop app is now built.** v0.8.3's release carried only
  the Linux and macOS archives: the Windows build job failed in its tests
  because the runner's Git-for-Windows `tar` misreads `C:\…` paths. The
  app's own updater now calls Windows' built-in `tar.exe` outright and
  never hands a drive-letter path to it, so this cannot recur on a user's
  machine either.

---

## v0.8.3 — 25 August 2026 — The desktop app, with self-update

### Added
- **chalk as a desktop app for Windows, macOS and Linux.** Every release now
  carries `chalk-desktop-…` archives: unpack, run, point it at your server.
  It is your server's own chalk in its own window, plus what a browser tab
  cannot do — links open in your system default browser, closing the window
  keeps chalk connected in the tray, and *away* is judged from the whole
  machine (idle time, and the screen lock on Windows and macOS) with no
  permission prompt. It updates itself on all three: a newer release is
  downloaded, checked against chalk's release signature and installed
  beside the running one — *Restart to update* switches over, and *Roll back*
  brings the previous version back if the new one disappoints. Details and
  the per-platform notes are in the README under "Desktop app".
- **A fourth sound theme: *empir*.** Medieval real-time-strategy sounds —
  horns, timber, blacksmith metal and war drums, with a chant-and-horn
  fanfare when you join a call. Pick it in profile → notifications, like the
  others.

---

## v0.8.2 — 24 August 2026 — Camera off done properly, remote video on a camera-off join

### Changed
- **Turning your camera off now really turns it off.** The browser's camera
  indicator (and the hardware LED) go out as soon as you switch the camera
  off during a call; it used to stay lit because the device was kept open
  for a faster toggle. Switching back on takes a moment longer while the
  camera reopens — nobody has to reconnect.

### Fixed
- Joining or rejoining a voice room with your camera off no longer hides the
  cameras that are already on in there. Their picture used to appear only
  once you switched your own camera on.
- The "chosen microphone not found — using the system default" notice in a
  voice call now names the missing microphone, and goes away on its own once
  it comes back (a Bluetooth headset switched on again, for instance) and the
  call has moved onto it. It used to stay on screen for the rest of the call.

## v0.8.1 — 24 August 2026 — Sound themes, the picture tile grid and the sidebar's voice section

### Added
- **Sound themes.** Notification sounds are now recorded cues, and you pick
  the set: *chalk* (scrapes, taps and dust on a board — the default),
  *gamegirl* (classic-handheld bleeps) or *runestone* (horns, bells, parchment
  and portals). The picker sits in profile → notifications next to the
  volume, plays the message cue as soon as you choose, and the play buttons
  below it preview every noise in the chosen theme. Like the volume, the
  choice stays on the device.
- **You can now see your server's identity fingerprint in settings, any time.**
  Account settings has a new "server identity" section showing the fingerprint
  your device pinned — in the same format your server's operator sees with
  `chalkctl serverkey show`, so you can compare the two and confirm nobody is
  impersonating your server. It also says how the identity was pinned and
  whether your current connection is running over the extra sealed channel.

### Changed
- **Sending several pictures in one message now shows them as a compact tile
  grid**, like the messengers you know — two side by side, larger sets as a
  2×2 with a "+N" tile that reveals the rest — instead of a tall stack of
  full-width images. Clicking a tile still opens the full picture, and files
  sent alongside keep their own rows.
- **Voice rooms now have their own "voice" section in the sidebar**, directly
  above the channel list, instead of being mixed in with text channels. The
  section appears only when you have a voice room, and text channels keep
  their groups and filter to themselves.

---

## v0.8.0 — 23 August 2026 — Signed messages, a pinned server identity, and keys that rotate themselves

### Added
- **Your device now notices membership changes on its own — even ones the
  server never announced.** Each device remembers who was in every channel
  (and under which identity key) and compares on every look; anyone added,
  removed, or changing keys since last time is called out in the channel,
  tagged "observed" to say your device derived it itself rather than being
  told. Crucially, the notice is recorded before your device would hand the
  channel key to any newcomer — so a member smuggled into the member list
  can never be silently keyed in. A key change that the member's own old key
  vouched for reads as a normal rotation; one that can't be linked reads as
  the warning it is.
- **Your device now remembers which server it signed up with, and can tell
  when something else answers in its place.** At registration chalk pins the
  server's cryptographic identity, and from then on every connection proves
  it — inside the encryption, beyond what the browser's padlock checks — with
  the whole conversation stream additionally sealed against tampering en
  route. If a different key ever answers, chalk stops with a full-screen
  warning showing both fingerprints; you continue only if your server's
  operator announced the change (they run `chalkctl serverkey show` to tell
  you the right one). The pin travels in your encrypted settings backup, so
  your other devices inherit it.
- **When someone is removed from a channel, the key now rotates on the next
  message — from anyone.** It used to wait for the channel owner to be online
  and click through; now whoever sends next does it automatically, in one
  step the server either commits whole or not at all, so two people rotating
  at once can never hand the channel two different keys. Until that happens,
  sending is held off rather than sealed under a key the removed person still
  has.
- **Editing a message no longer erases the evidence of what it said before.**
  Each edit is now signed like a fresh message and linked to the exact version
  it replaced, and the replaced versions are kept (encrypted, up to 64 per
  message) so your devices can check that an edited message really is a
  straight line of the author's own edits. An "(edited)" marker whose history
  can't be verified says so instead of pretending; deleting a message still
  removes every stored version. Reactions are signed the same way now — including
  taking a reaction back, which used to be visible to the server as a "cleared"
  signal and is now just another sealed update it can't read.
- **Messages now carry your cryptographic signature, and chalk checks it on
  every message you read.** Each message you send is signed with your identity
  key inside the encryption, so the people you chat with can tell it really
  came from you — the server relaying it can no longer be the only word on
  who said what. Messages whose signature doesn't check out are still shown,
  but under a clear warning ("sender mismatch", "signature invalid"); messages
  from before this build are marked "(unsigned)" quietly, with no alarm. A
  message the server delivers twice under different identities now renders
  only once.
## v0.7.10 — 9 August 2026 — A card on every name, and calls that remember what went wrong

### Added
- **A voice call that reconnects can now tell you why.** The call's debug
  drawer used to lose its event log in a reconnect — the record of what went
  wrong was wiped by the recovery. The log now survives for the whole browser
  session, notes when the connection dropped and came back (with a reconnect
  counter in the drawer), and captures a snapshot of the network path at the
  moment a connection starts degrading. "copy report" after a bad call now
  shows what led up to it, even from a call that is already over.
- **Rest the pointer on a name in a conversation to see who it is.** Names in
  the message list are cut short to keep the messages lined up, and the only
  way to read a long one was the browser's own grey tooltip. Now a card comes
  up beside it with the full name, the person's display name, whether they are
  around, and — for a friend who isn't — when they were last seen. It works in
  threads too.

### Changed
- **The phone's `@ voice` row says who is in a room, not just how many.** Open
  it and a live room lists the people in it under its name, with the same
  muted / camera / sharing marks the desktop roster uses — so you can tell
  whether it is the conversation you wanted before you walk into it.
- **The friends-list card shows display names.** Hovering someone in the
  friends list already showed their name and whether they were online; it now
  also shows the display name they set on their profile, when that is
  something other than their username.

### Fixed
- **Expanding `@ voice` on a phone no longer squeezes the rooms.** The list
  was splitting the screen with the conversations below it, which cut the
  room's row off mid-line. It now takes the room it needs — growing with the
  people in a busy room, and scrolling on its own once it has taken 40% of the
  screen. The **hidden** shelf was doing the same thing and no longer does.

## v0.7.9 — 8 August 2026 — Call layout you choose, and voice off the phone's home screen

### Added
- **Switch a call between tiles and the spotlight yourself.** A **tiles** button
  next to **debug** picks the layout instead of leaving it to the participant
  count: equal tiles for two people, or one big tile in a group, and it stays
  where you put it while somebody shares their screen.
- **A screen share's sound has its own volume and mute.** Turn the game or the
  video down without turning the person sharing it down with it — the controls
  are on their share's tile, next to **hide for me**.

### Changed
- **The voice buttons are out of the way on a phone.** In the conversation-list
  layout, the mute / deafen / camera / share row no longer sits across the
  bottom of every screen — it appears when you join a room and goes away when
  you leave. The settings it used to hold before a call (join muted, join with
  the camera off) are in **settings ▸ voice**.
- **Voice rooms have their own row on a phone.** They used to sit in the
  conversation list, sorted by whatever was last dropped in their scratchpad,
  pushing people you actually talk to down the screen. They now live behind a
  single **@ voice** row under **@ friends**, which says how many rooms have
  somebody in them, and still shows a dot if one of them has unread messages.
  Searching finds them either way.
- **A little more room to type on a phone.** The message box gained back the
  padding that was sitting around the send button and the F/G/E/C block.

### Fixed
- **The tile view now appears when a third person joins**, even if you had
  clicked someone's face to focus it while the call was still just the two of
  you. Focusing a face in a one-to-one call no longer counts as refusing the
  tiles.
- **The C on the phone's code button is centred** like the other three.

---

## v0.7.8 — 8 August 2026 — The whole window, and a composer that fits a phone

### Added
- **Let chalk use the whole window.** The app has always been capped at a
  centred column, which is right on a laptop and wasteful on a wide monitor —
  on a 2560px screen more than half the window was empty background, and
  opening a thread narrowed the very conversation it belonged to. Appearance
  settings now have a **layout width** setting: leave it centred, or switch to
  full window and give all of that space to the conversation. Text rows, the
  header and the composer stretch; photos, code blocks and link cards keep
  their own sizes. It is remembered per device, so an ultrawide desktop and a
  laptop can disagree — and on a phone, where the layout already fills the
  screen, it changes nothing.

### Changed
- **Enter no longer sends on a phone.** The return key on an on-screen
  keyboard has no shift beside it to pair with, so it now starts a new line
  like it does everywhere else on a phone, and the send button is the only way
  to post. Nothing changes on a desktop: Enter still sends, Shift+Enter still
  breaks the line.
- **More room to type on a phone.** The buttons beside the message box shrink
  to their initials — F, G, E, C — giving the field back the width four words
  were taking, and the send button is now as tall as the box itself instead of
  a chip in the corner. The taller send button is on the desktop too.

- **The thread panel takes a fairer share of a wide window.** It was a fixed
  narrow column, which looked stranded next to a full-width conversation and
  left the reply box cramped. It now grows with the window — up to a point,
  since a thread of short replies does not need half a monitor — while the
  conversation keeps the larger share. On a normal-width window it is exactly
  as wide as before.

### Fixed
- **The send button no longer hangs off the edge of a phone screen.** The
  message box was wider than the screen it sat on, which pushed the button
  past the right edge and let the whole page scroll sideways.

---

## v0.7.6 — 6 August 2026 — Account security and the roster at a glance

Same contents as v0.7.5, plus a fix to the release pipeline itself. v0.7.5 was
tagged but never built — GitHub dropped the trigger that starts a release, so
that version has no image and no binaries behind it. Install this one; every
change listed under v0.7.5 below is in it.

---

## v0.7.5 — 6 August 2026 — Account security and the roster at a glance

*Tagged but never published — see v0.7.6 above.*

### Added
- **Rest the pointer on a friend to see who they are and when they were last
  around.** The roster's coloured dot says whether someone is there, but never
  since when — an away dot looks the same after two minutes and after four
  hours. Hovering a friend for a moment now brings up a small card with their
  name in their own colour, whether they are online, away or offline, and
  "last seen 20m ago" when they are not online. It replaces the plain browser
  tooltip that used to appear there, and it shows for keyboard users too when
  a roster row is tabbed to.
- **Drag the line above the message box to make it bigger.** The box could
  always be resized by its bottom-right corner, but that grip is easy to miss
  and the size it set was forgotten on the next reload. The divider between the
  conversation and what you are typing is now a handle: drag it up for a taller
  box, down for a shorter one, double-click it to go back to normal. The size
  you pick is remembered and follows you to your other devices.

### Fixed
- **The password reset told a stranger whether your account existed.** Typing a
  username into the reset form and guessing at the phrase gave a different
  answer for "no such account" than for "wrong words" — and answered the first
  one far faster — so anyone could work through a list of names and learn which
  ones were real. Every way of getting the username or the phrase wrong now
  gives the same answer, takes the same time, and says the same thing. If your
  account is blocked or your phrase has already been spent, you are still told
  so plainly — but only once you have typed the right phrase.
- **Sign-in and account screens said "HTTP 401" instead of what went wrong.**
  Wrong password, wrong authenticator code, an expired invite, a phrase that
  did not match: all of them reached the screen as a bare status number,
  because the messages the server was sending were being thrown away before
  anyone could read them. The real reason now shows on the login screen, the
  signup wizard, the account-migration screen, the security panel and the
  password reset.
- **A number in the tab title with nothing on screen to explain it.** Friend
  requests you had never opened counted toward the unread badge, but the only
  place they appeared was two clicks inside the friends panel — so the count
  stuck there through logging out, logging back in, and reinstalling the app,
  with no dot or row anywhere pointing at it. The waiting count now sits on the
  "you" menu itself and again on its friends entry, and opening friends takes
  you straight to the requests instead of to the add form.

### Changed
- **Changing a security setting now signs your other devices out.** Replacing
  your authenticator app, adding or removing a passkey, or generating a fresh
  recovery phrase used to leave every other signed-in device exactly where it
  was — including anyone else's, which is usually the reason you were changing
  it. Those actions now end every other session, the way changing your password
  already did. The device you are using stays signed in, and setting up
  two-factor for the first time does not sign anything out.
- **New servers now refuse unsigned channel keys out of the box.** The check
  that stops a server handing out a key it made up itself has been available
  since the signed-key work landed, but it had to be switched on by hand, so a
  freshly installed chalk went without it until someone remembered. A new
  install now has it on from the start. Existing servers are untouched:
  upgrading keeps your current setting, and `chalkctl wrapsig status` still
  tells you when it is safe to turn on.
- **Picking a group for a new channel now offers the ones you already have.**
  The group field was a plain text box, and the groups already in your roster
  only showed up in the browser's own dropdown — an unstyled grey box that
  looked nothing like the rest of chalk, and easy to type straight past into a
  second "general". It is now a list of your existing groups with a "+ new
  group…" entry at the bottom for when you actually want a new one.
- **A backgrounded or unfocused chalk stays online for longer.** Hiding the tab
  now takes just under six minutes to show you as away instead of two, and
  leaving chalk on screen while you work in another window takes 23 minutes of
  no activity instead of ten. Returning to the tab or touching chalk clears it
  instantly as before.
- **Away no longer arrives after a single quiet minute.** Where chalk can watch
  system-wide idleness — Chrome, with the permission granted, which is how away
  detection is meant to run — a minute of not touching the keyboard or mouse was
  enough to show you as away to everyone, in the middle of reading a long thread
  or listening on a call. It now takes ten minutes of no activity anywhere on
  the machine. Coming back clears it instantly as before, and a locked screen
  still shows you away straight away.

---

## v0.7.4 — 6 August 2026 — App title bar and staying caught up

### Changed
- **The installed app uses its own title bar.** With chalk installed as an app,
  the window's title bar is now chalk's own header — the presence pill and
  account menu sit up there beside the window buttons, instead of below a
  browser title bar that only said "chalk". That gives the conversation back the
  height of a whole row. Where the browser doesn't offer this, or if you turn it
  off from the app menu, the window looks exactly as it did before.

### Fixed
- Reopening a thread now shows the replies you missed. On a phone especially, a
  thread you had opened earlier could stay frozen on an old set of replies — the
  conversation itself showed a newer reply under the message, and the thread's
  own "new" dot still cleared when you opened it, but the replies never appeared
  until you reloaded chalk. Threads now re-read their replies each time you open
  one, when the connection comes back, and when you return to chalk from another
  app.
- Opening a channel or a thread could still leave the feed a little short of
  the newest message when something around it settled a moment after it opened
  — a picture in the message a thread hangs off, or the box you type in growing
  to fit a preview. The view now follows the end of the feed through that too,
  instead of staying where the end used to be.

---

## v0.7.3 — 5 August 2026 — Catppuccin themes

### Added
- **Two Catppuccin themes.** The theme picker now has "catppuccin-mocha", the
  pastel dark flavor with its mauve accent, and "catppuccin-latte", the light
  one. Both are the published palettes, with a few tones nudged darker or
  lighter where the originals were too faint to read as chat text.

### Fixed
- Reading back through a conversation while its photos were still loading no
  longer throws you backwards. A picture above you finishing its decrypt used
  to push everything down under you, leaving the view sitting on that picture
  instead of on the line you were reading; the feed now stays put through it.

---

## v0.7.2 — 4 August 2026 — Parking-lot privacy screen

### Added
- A setting to hide the rest of chalk while you are parked, not just the
  conversation. With it on, the channel list, your friends, your own name and
  the call bar are blurred out, the browser tab stops showing how many messages
  are waiting, and notification sounds go quiet until you come back. Off by
  default — chalk always starts parked, and a blurred window on every reload
  would be a strange greeting. It lives with the other parking-lot settings.

### Changed
- F9 now brings you back as well as hiding you. Pressing it a second time
  returns to exactly what you were reading — the same channel, the thread you
  had open, the panel that was up beside it — instead of leaving you to find
  your way back through the channel list. A press in the first moment after
  parking is ignored, so hitting the key twice in a panic cannot un-hide what
  the first press just hid.

---

## v0.7.1 — 4 August 2026 — Verification backup and server logs

### Added
- The people you have verified — and the keys your app recognises for everyone
  else — are now backed up, encrypted with your identity, which the server has
  no key for. A new browser or a cleared profile used to meet everyone as a
  stranger, which is exactly when a swapped key goes unnoticed; now unlocking
  your encryption phrase brings them back. Verifying someone on your phone also
  reaches your other devices. Settings shows what is backed up, and tells you if
  two of your devices disagree about someone's key.
- The server now records what happens to sign-ins: an account being locked out
  after too many wrong codes, a login refused for coming in too fast, failed
  and successful sign-ins, and attempts on accounts that have been blocked or
  deleted — each with the address it came from. Repeated attempts from one
  address collapse to a single line, so a flood cannot bury the log or fill a
  disk. Set `CHALK_OPLOG_SECURITY=false` to turn it off.
- The server can log who is connected on a timer: names, devices, addresses,
  how long they have been online and their connection round-trip, plus database
  health. This is off unless you set `CHALK_OPLOG_SNAPSHOT_INTERVAL` (say
  `5m`), because chalk encrypts what people say but a standing record of who
  was online from where is not something anyone should get by accident.
- Requests the server takes an unusually long time to answer are now logged
  with how long they took. Threshold is `CHALK_OPLOG_SLOW_REQUEST`, two seconds
  by default; a healthy server prints nothing.
- Deployments now keep a full web access log — every request that reaches the
  site, including the ones the app never sees, such as redirects, certificate
  traffic and anything turned away at the door. Read it with `journalctl -u
  chalk-caddy`. Session cookies and authorization headers are left out, but the
  log does record which address asked for what and when, so set how long your
  server keeps its logs deliberately. Servers set up before this pick it up on
  the next `chalkctl init --force`.

### Fixed
- Opening a channel or a thread stopped a few pixels short of the newest
  message, so the feed could always be nudged down a little further. It now
  lands flush against the end.
- `chalkctl wrapsig status` failed with a database error instead of reporting
  readiness, so there was no way to tell whether a server could safely require
  signed conversation keys.

## v0.7.0 — 4 August 2026 — Signed keys and guest rooms

### Changed
- Changing your password now signs out your other devices, and resetting your
  password with the recovery phrase signs out everything — so if someone had
  quietly gotten into your account, changing your credentials actually locks
  them out. Previously their session kept working.
- Rotating your recovery phrase, replacing your authenticator app, and adding
  or removing a passkey now ask for your password and a current two-factor
  code first. Being signed in used to be enough, which meant anyone who got
  hold of a signed-in browser could quietly take the account over and lock
  you out of it.
- Servers set up with `chalkctl` now see visitors' real addresses rather than
  their own web proxy, so limits meant to stop one abusive client no longer
  affect everyone at once, and the sessions list shows where you signed in
  from. Existing servers get this on their next update.
- Guest voice rooms are now off unless the server is set up to allow them.
  Servers configured with `chalkctl` keep whatever they had.
- Sign-in, sign-up and recovery attempts are now rate-limited per address, so
  a script hammering the server gets told to slow down instead of tying it up
  for everyone. Normal use stays well inside the limit.
- A signed-in session now expires at most 90 days after you signed in, no
  matter how actively it is used. Signing in again is all it takes.
- The key that encrypts a conversation now carries a signature from the person
  who handed it to you, and your app checks it. Before, it could only tell that
  a key had been sealed for you — not who sealed it, which meant a server that
  had been tampered with could have slipped in a key it could read. Once a
  conversation has received one signed key, your app will not accept an
  unsigned one for it again. The lock in the channel header shows this under
  "wrap signature". Existing conversations keep working and upgrade themselves:
  whenever someone who holds a conversation's key opens it, their app quietly
  re-issues any old unsigned copies as signed ones, so the switchover needs no
  action from anyone.
- Server operators get a new setting, `CHALK_WRAP_SIG_REQUIRED` (written into
  the config by `chalkctl`, off by default). Turning it on ends the transition:
  unsigned conversation keys are then refused outright, on the server and in
  the app. `chalkctl wrapsig` tells you when it's safe to do that — it reports
  how many conversation keys have been re-issued as signed, names the people
  still on an old one, and `chalkctl wrapsig enable` refuses to switch over
  while anyone would be locked out. `chalkctl wrapsig disable` turns it back
  off if you need to.
- The server now also refuses oversized key blobs, keys parked at implausible
  future versions, and one member silently replacing another member's stored
  key copy — tightening what a compromised account can do quietly.
- Guest room links now prove who issued them. The link carries a small extra
  piece so the guest's browser can check that the room key really came from the
  person who created the link, instead of trusting whatever the server hands
  back. Links are a little longer as a result. Links you created before this
  update keep working until they expire.
- The members list now says where a conversation's key came from — who signed
  it, and whether that person's identity has been checked in person. Members
  you've seen before but never verified read "recognised" rather than
  "unverified", because your app does recognise them; it just hasn't had the
  in-person confirmation.
- When someone's identity key stops matching the one your app remembers, the
  members list now says so up front instead of only marking a small badge. It
  explains both reasons that happens — they reinstalled chalk, or something is
  interfering — because you can't tell which without checking with them
  directly.
- You now get a note above the composer when someone joins a conversation
  you're in. Whoever joins can read everything from that point on, so it's
  worth seeing rather than only appearing in the members list.

### Added
- **Temporary voice rooms with guest links.** A voice channel can now be
  created with a lifespan (an hour up to a month). Its creator can hand out
  one-off links that let people *without a chalk account* join the call and
  its scratchpad — they click the link, pick a name, and they're in. Guests
  see and reach only that one room; when the timer runs out, the room and
  everything said in it are permanently deleted for everyone, and the links
  die with it. Links are shown once at creation, work for at most 24 hours,
  can be revoked, and a countdown on the room shows how long it has left.
  Whoever holds a link can join as that guest, so share links like keys.
- Server operators get `chalkctl ephemeral` to list, destroy, or disable
  guest rooms, and the media relay no longer forwards to private network
  addresses — a hardening that applies to regular calls too.

### Fixed
- The members list showed "key changed" for every member the first time you
  opened it, even when nothing had changed. That's the warning that matters
  most, so having it appear by default made it meaningless; it now appears only
  when someone's identity key really is different from the one your app
  remembers.
- Opening a conversation with a few unread messages and a photo among them
  could throw you off the newest message a moment after it appeared: the view
  jumped up to the top of the picture, leaving the latest messages below the
  fold. It was easiest to hit on a phone, going back and forth between
  conversations. Chalk now settles where to put you when the conversation
  opens, and a picture finishing loading no longer moves you.

---

## v0.6.4 — 3 August 2026 — Where you left off

### Fixed
- Opening a conversation with a lot of unread messages — or coming back to one
  after your phone put the app to sleep — put you on the first message you had
  not read, but tucked the "new messages" line underneath the channel name bar
  at the top, where you could not see it. With no marker in view and the newest
  message still below the fold, it looked like the app had scrolled somewhere
  at random instead of to where you left off. The line now lands just under the
  bar, where it can be read.

---

## v0.6.3 — 3 August 2026 — Hidden channels

### Added
- Channels can be hidden from your list. Right-click a channel (long-press on
  a touchscreen) and pick "hide" to put it away until you ask for it back, or
  "till new" to put it away until somebody posts in it again — the channel
  comes back on its own the moment a new message lands. A "hidden" row appears
  under the channel list with a count; open it to see what you have put away,
  jump into any of them, or show one again from the same menu. Hiding is only
  about your own list: nobody else's changes, you stay in the channel, and it
  still notifies you exactly as before — if you want a channel quiet, that is
  what its notification setting is for. A hidden channel with something unread
  shows a dot on the "hidden" row, so putting one away can't silently swallow a
  mention. Your hidden channels follow you to your other devices, and the phone
  conversation list honours them too.

### Fixed
- Swiping back to the conversation list on a phone could leave the screen
  stuck: the conversation slid part-way off and stopped there, showing a mostly
  blank page that swiping again did nothing to fix. It happened when something
  redrew under your finger mid-swipe — a picture finishing loading, a message
  arriving — which made the phone drop the rest of the gesture. Touching the
  screen now always brings the conversation back.

---

## v0.6.2 — 3 August 2026 — Nano markdown, shortcuts in settings, and a saner landing spot

### Added
- Messages can show italics, bold and code, if you want them to. Turn on nano
  markdown in settings under chat, and asterisks and backticks in the messages
  you receive render as emphasis and fixed-width code instead of showing as
  characters. It is your setting and nobody else's: what you type is never
  touched — the composer doesn't rewrite anything and doesn't preview anything
  — and the people you write to see the plain characters unless they have
  turned it on for themselves. Three markers and nothing more: no headings,
  lists, quotes or link syntax. Copying a message still gives you exactly what
  was typed.

### Changed
- The keyboard shortcuts are in settings now, under chat → keyboard shortcuts,
  instead of behind a "?" beside the send button. The composer was running out
  of room on a phone, and a cheat sheet is something you read once rather than
  a button you need next to what you're typing.
- Opening a conversation with a handful of new messages puts you at the newest
  one, with the "new messages" line still on screen above it. Before, any
  unread message at all parked you at that line with the newest message hidden
  below the fold — which on a phone happened nearly every time you came back
  from the conversation list. A run of new messages taller than the screen
  still lands you at the line, where you would otherwise have to scroll up to
  find what you missed.

### Fixed
- Swiping back to the conversation list works when your finger starts on a
  code block. A code card scrolls sideways, so any touch that landed on one
  was treated as panning the snippet — even when it was already at its left
  edge with nothing to pan, which left the gesture dead over every code
  message.

## v0.6.1 — 2 August 2026 — Paste code, see who reacted, and a swipe that follows your finger

### Added
- You can now see who sent a reaction. Hover a reaction under a message and a
  card lists the people behind it; on a phone, press and hold the reaction for
  the same list. Tabbing to a reaction shows it too.
- You can share code without it falling apart. A new CODE button beside emoji,
  file and GIF opens a box to paste a snippet into; it arrives as a block that
  keeps its indentation and line breaks, stays in a fixed-width font whatever
  font you've chosen for the rest of chalk, and scrolls sideways rather than
  wrapping long lines into nonsense. You can label it with a language, write a
  message to go with it, and anyone reading can copy the whole thing back out
  with one click — without the surrounding chatter. Long snippets fold up so
  they don't bury the conversation. Searching finds text inside a pasted
  snippet, not just the message around it.

### Changed
- The keyboard-shortcuts "?" moved from the button block to sit beside the send
  button, and it's now available while you're editing a message too.
- On phones, the swipe back to your conversation list now follows your finger.
  The conversation slides with the touch and settles when you let go, instead
  of the screen changing the instant you crossed some invisible distance — and
  a swipe you think better of halfway puts everything back rather than
  navigating. A quick flick works as well as a long drag.

### Fixed
- Copying a GIF or a link-preview message now copies something useful. "copy"
  on those rows used to hand you a line of internal gibberish instead of the
  link or the text you wrote.
- Desktop notifications for a GIF or link-preview message no longer show that
  same gibberish in the banner.
- You can now swipe your way out of a thread on a phone. An open thread covers
  the whole screen, including the back button, so the small × in its corner was
  the only way out and swiping did nothing. Swiping right leaves the thread, and
  swiping again leaves the conversation. The list of active threads closes the
  same way.
- The back swipe no longer fights the browser's own. Swiping right in a
  conversation could drag the whole page sideways a short distance and snap back
  instead of going back, and which of the two gestures won was unpredictable.
- The conversation list no longer previews an out-of-date message. A row could
  keep showing the message before the newest one — including one you had just
  sent yourself — until you reloaded the page. Sending, reading history and
  receiving now all keep the list current.
- The thread list no longer loses the message text it had already shown. Rows
  went back to blank placeholder lines after the list refreshed itself, and
  once that happened they stayed blank for the rest of the session. Threads
  that appear later, or whose newest reply changes, now fill in too.
- Opening a channel with a lot of unread messages no longer throws you to the
  newest message a moment after landing. The view used to settle on the "new
  messages" line, then jump to the bottom as soon as older history filled in
  behind it — losing the place you were meant to start reading. It now stays
  on the line, and nothing but your own scrolling moves it.
- A channel you have never opened, or one you are hundreds of messages behind
  in, no longer keeps loading older pages by itself until it reaches the very
  beginning. It fills in enough history to give the first unread message some
  context above it and then stops, leaving the usual "load older messages"
  button for going further back.

---

## v0.6.0 — 2 August 2026 — Ask the server how it's doing

### Added
- Anyone running a server can now ask it how it is doing. A single command
  reports how big the database is, how much of it is being served from memory,
  how it has grown month by month, and — more usefully — the things that
  explain a server that feels slow: work left half-finished by a connection
  that walked away, tables being read from end to end because a lookup has no
  shortcut, space taken up by rows that were deleted but never cleared out.
  It reads only the running totals the database already keeps for itself, so
  it costs nothing to ask and is safe on a busy server. Adding `--sample 30s`
  watches for half a minute and reports what is happening right now rather
  than since the server started. Finding out which individual queries are
  slowest is available too, but has to be switched on when setting the server
  up, because measuring that costs a little on every query.

---

## v0.5.9 — 2 August 2026 — Take your server with you, and a maintenance page while you do

### Added
- Your server can now be backed up and moved to another machine. One command
  writes a single password-protected file holding the whole database — every
  message, channel, attachment and account — plus the one server key without
  which nobody's authenticator app would work again. On the new machine you
  set the server up as normal, so it gets its own certificates and you can see
  it working before any of your data is at stake, then point the restore at
  that file. It tells you where the backup came from and asks you to confirm
  before it writes anything, and if anything goes wrong mid-way the existing
  data is left exactly as it was. Everyone stays signed in and keeps their
  history; only passkeys need re-adding, and only if the address changed.
  Taking a backup does not interrupt anyone using the server.
- Servers can now be put into maintenance mode while work is going on. Instead
  of the browser error people used to get when the server was taken down, the
  site shows a proper "chalk is under maintenance" page, with whatever note the
  person running the server wants on it — when it will be back, for instance.
  The address keeps working throughout, so nothing has to be re-trusted or
  re-issued when it comes back, and turning it off puts everyone straight back
  into chalk.

---

## v0.5.8 — 2 August 2026 — Sounds with real chalk grain, and calls that announce themselves

### Added
- Calls now make a sound: one when you connect, one when you leave, and a
  shorter one each time somebody else joins or leaves the room you're in.
  Yours is a warm two-stroke chalk mark, theirs a single light one, and each
  pair rises on the way in and falls on the way out — so you can tell who it
  was about without looking. Like every chalk sound they are generated on the
  device, not sample files. All four are on out of the box and can be turned
  off individually under "chalk's own noises" in notification settings, where
  the play button previews them.

### Changed
- Every chalk sound now has the grain of real chalk. Where they used to be
  smooth little swishes, each one now rasps the way a stick of chalk actually
  does — a fine, irregular crumble as it drags — and opens with the light tick
  of the chalk touching down. They stay in the same warm range as before,
  well clear of the screech; they just sound like chalk on a board rather than
  like a filtered hiss.
- The marker that appears in a backgrounded tab's title when something needs
  you now travels from one end of the name to the other instead of blinking
  in place — easier to catch out of the corner of your eye in a crowded tab
  strip or a long window list. While it is travelling the unread count steps
  aside, and returns as soon as you look at the tab.

## v0.5.7 — 1 August 2026 — Four fonts, tamed scrollbars and a boss key

### Added
- Three more typefaces ship with chalk — JetBrains Mono, Fira Code and
  Cascadia Code — pickable in appearance settings alongside Hack. All three
  are ligature fonts, so arrows and comparison operators render fused. Like
  the existing font setting the choice is per device, and like Hack they come
  with chalk itself: nothing is ever fetched from a font CDN.
- Pressing F9 anywhere in chalk drops you straight onto the parking lot —
  messages, the composer and any open side panel go away in one keystroke,
  even mid-sentence. Pressing it again does not bring the conversation back;
  you return by picking a channel, so a panicked second tap can't undo the
  first. Like the voice keys, it only works while a chalk tab is in front.
- Appearance settings can hide scrollbars entirely, per device. The wheel,
  trackpad and keyboard scroll as before; the bars just stop being drawn and
  the message pane reclaims the strip they sat in.

### Changed
- Scrollbars now follow the active theme — a slim green thumb on a
  transparent track instead of the browser's grey bar — and the message pane
  keeps a small lane for it, so it no longer sits flush against the text or
  crowds the search button in the channel bar.

### Fixed
- The composer's keyboard shortcut sheet no longer renders as a narrow
  column with every description broken across several lines in Safari on
  desktop.

## v0.5.6 — 1 August 2026 — Steady settings and a pinned channel bar

### Changed
- The channel name bar now stays pinned to the top of the message pane on
  desktop while you scroll back, as it already did on phones — you always
  see which room you're reading, and the search button stays in reach.
- The voice & video settings window is organized into tabs — audio, camera,
  calls — instead of one long scroll.

### Fixed
- The profile window changed size and jumped around as you clicked through
  its tabs. Both it and the voice & video window now keep one steady frame
  whichever tab is open.
- On phones the profile window's tabs ran off the right edge and had to be
  scrolled sideways to find. Tabs now wrap into rows, all visible, with
  bigger touch targets.
- On phones there was no visible version number and no way to reach the
  changelog — the version badge next to the logo only shows on wide screens.
  The profile window now carries the version at the bottom of every tab, and
  tapping it opens the changelog, on any screen size.
- On phones, a clipped line of message text could show through the thin gap
  just below the pinned channel bar while scrolling. The gap is solid now.
- Pictures in messages older than a day showed as an empty row — just the
  sender and time, no image — when the message came from scrolling back
  through history (or was simply the latest message in a quiet channel).
  Images now load with the message no matter how old it is.

## v0.5.5 — 1 August 2026 — Tidier settings and shorter links

### Added
- The profile window has a filter box: type "volume" or "passkey" and only
  the matching settings show, whichever tab they live on. Clearing it (or
  tapping a tab) brings the tabs back.
- Long web addresses in messages now show as a compact
  `[example.com/where-it-points…]` label — the start of the address, with
  the tracking gibberish dropped — instead of filling the line. The link
  still opens the full address, hovering shows it, and right-click →
  "copy link address" still copies the real URL. Prefer raw URLs? Switch it
  off under profile → chat.

### Changed
- The profile window's settings are now grouped into five tabs — account,
  appearance, chat, notifications, media — instead of one long scroll.
- Pasting a Twitch or Amazon (amazon.at / amazon.de / amazon.com) link now
  offers a preview card, like YouTube and Steam links already did. As
  always, only the sender's chalk fetches the page, previews are opt-in,
  and you can add or remove sites yourself under profile → link previews.

### Fixed
- On iPhones, swiping back to the conversation list did nothing when the
  swipe started on a picture: the browser began dragging the picture
  instead, and a stray tap could leave you on the black full-screen image
  view with no obvious way out. Pictures no longer drag, so the swipe works
  on them like anywhere else — and the full-screen view itself now closes
  with the same swipe-right (a tap still closes it too).

## v0.5.4 — 1 August 2026 — Off stays off, and tiles you can read

### Added
- Optional latency readout on the video tiles: each person's round trip in
  milliseconds, in the corner of their tile, amber past 150 ms and red past
  300 ms — so "why do we keep talking over each other" has an answer you can
  point at. Off by default; switch it on in voice & video. The number used
  to be reachable only through the debug drawer.

### Changed
- A browser you have never used voice on now starts muted, instead of
  joining your first room with a live microphone. Voice & video has a
  "start muted on a new device" setting that follows your account, so a new
  machine, a private window or a cleared profile all behave the same way. On
  a machine you have already used, the mute button stays in charge —
  whatever you last set it to is what you join with, as before.
- "Mute for me" and the per-person volume sliders in a voice room now
  follow your account instead of living on one browser. Silence someone on
  the laptop and they stay silenced on the desktop, on a new device, and
  after a reinstall — and a change made in one place reaches a call already
  running elsewhere. The list is encrypted on your device before it is
  stored, so the server never learns who you have silenced.

### Fixed
- The controls on a video tile — "mute for me", the volume slider, the
  pop-out button — were too small to read comfortably, and on the light
  themes they were drawn in dark text on the tile's black strip, which made
  them close to invisible. They are larger now and always light against that
  strip whichever theme you use, and the volume slider has a track and handle
  worth aiming at. On the small strip tiles the button reads "mute" instead
  of "mute for me" so the words still fit.
- Joining a voice room with your camera switched off still opened the
  camera: nothing was ever sent, but the browser's camera indicator lit up
  for the whole call, which is impossible to tell apart from actually being
  on film. With the camera off it is now not opened at all, and the
  indicator stays dark. Switching the camera on during a call asks for
  camera permission at that moment the first time, and takes a second to
  reach the others.

## v0.5.3 — 1 August 2026 — Honest unread and a wider back swipe

### Fixed
- The swipe-right gesture back to the conversation list couldn't be
  triggered when the swipe started near the right edge of the screen: it
  demanded more travel than the remaining screen width allowed, so the
  finger ran off the glass first. The required distance now shrinks to fit
  the room the finger actually has (with a floor, so a tap that wobbles
  sideways still never navigates).
- In conversations with images, the view could end up stuck above the
  newest messages and scrolling down never quite reached them: pictures
  finishing their decryption above the view silently pushed the feed down
  under the reader. When you're at the bottom of a conversation, the view
  now stays on the newest message through that late growth.
- On the phone conversation list, messages arriving in the conversation you
  last had open were silently marked read — no unread badge on its row, and
  no "new messages" divider when you went back in. They now stay unread
  until you actually open the conversation.

## v0.5.2 — 1 August 2026 — The back swipe that works

### Changed
- The phone conversation list's quick filter now sits behind a
  magnifying-glass button next to the add-friend and new-channel buttons,
  instead of appearing on its own once the list grows. Tap to show the
  filter, tap again to hide it and clear the query.

### Fixed
- The swipe-right gesture back to the conversation list didn't work on
  iPhones: it required starting the swipe at the very edge of the screen,
  which iOS reserves for its own back gesture, so the app never saw it.
  Swiping right now works from anywhere in the conversation; sideways
  drags on things that pan or slide (wide code blocks, the call volume
  slider) still do that instead of navigating.

## v0.5.1 — 1 August 2026 — Sturdier calls and a handier phone list

### Added
- The phone's conversation-list view now has a pinned "friends" entry that
  expands to your full friends list — everyone with their online status,
  online friends first — so you can find someone without scanning the
  conversation list. Tapping a friend opens your chat with them.
- The phone's conversation-list view now shows a quick filter above the
  conversations once the list is long enough, matching the filter the
  desktop sidebar already had.
- On phones, you can now swipe right from the left edge of a conversation
  to go back to the conversation list, instead of reaching for the back
  button.
- Call tiles now show a green dot while sound is coming from that person, so
  you can see who is talking at a glance. Your own tile shows it while your
  mic is live and unmuted.

### Changed
- Group calls with three or more people now show everyone in a grid of
  equal-size tiles instead of one big picture with small thumbnails — rows
  are added as people join, and past four participants the scratchpad
  shrinks to give the grid more room. Clicking a tile still brings back the
  big-picture view focused on that person (click the big picture to return
  to the grid), and a screen share still takes the spotlight. Two-person
  calls look the same as before.

### Fixed
- A connection dropped for unresponsiveness — easiest to hit during a video
  call on a slow uplink — used to strand the app on a "ping timeout" error
  until you refreshed the page. It now reconnects automatically like any
  other network drop.
- Losing the connection mid-call used to kick you out of the voice room for
  good, with a manual rejoin once you were back online. The room is now
  rejoined automatically as soon as the connection recovers, without
  switching you away from whatever channel you were reading.
- The microphone chosen in settings could silently stop applying — typically
  after a browser restart, or when the chosen headset wasn't connected yet
  at join time — and calls fell back to the built-in mic (most visible on
  macOS with AirPods). The chosen mic is now remembered by name: it is found
  again across restarts, connecting it mid-call switches the call over to it
  automatically, and when it is genuinely absent chalk says so instead of
  switching silently.

## v0.5.0 — 31 July 2026 — Zuckermode and message search

### Added
- **Zuckermode: a WhatsApp-style home screen for phones.** Opt in under
  settings → channel list, and on a phone chalk opens to one list of every
  conversation — people and channels together, newest first, each row
  showing who spoke last and a preview of what they said, plus the usual
  unread dot. Tap a conversation to open it full-screen; the back arrow in
  its header returns to the list. The parking lot and your thread inbox
  stay pinned above the list, and the two "+" buttons for friends and
  channels move into its header. Previews are decrypted on your device
  like everything else — the server still never reads a message. Off by
  default; desktop keeps the classic sidebar either way.
- **Search your messages.** A search button in the channel header — or
  Ctrl/Cmd+K anywhere — finds messages in the current channel or across every
  conversation loaded on this device, matching on text, sender and channel
  name. Clicking a result jumps straight to the message; results from inside
  a thread open that thread. Because chalk is end-to-end encrypted, search
  runs entirely on your device over messages it has already decrypted.
- **Search can go all the way back.** When what's loaded isn't enough, one
  click walks the current channel's entire history — with a live count, how
  far back it has reached, and a stop button — and results appear as they're
  found. Nothing is fetched until you ask; messages this device never had
  the keys for are counted and reported rather than silently skipped.

### Fixed
- **Giphy GIFs are no longer tiny on Safari.** On Safari — desktop and
  iPhone — GIFs in the feed rendered at a fraction of their real size, much
  smaller than in other browsers. They now display at the same size
  everywhere.

## v0.4.10 — 31 July 2026 — Phone polish and real YouTube titles

### Changed
- **Working next to a visible chalk window keeps you online longer.** With
  chalk on screen but another window focused, the away dot now waits 10
  minutes of no interaction instead of 5 before showing you as away.
- **Reactions are easier to hit on phones.** The quick-react emoji row on a
  long-pressed message and the cells of the full emoji picker were sized for
  a mouse pointer; on touch screens they now have proper thumb-sized targets.

### Fixed
- **YouTube link previews no longer show a wrong card.** Pasting a YouTube
  video link sometimes produced a card with an empty " - YouTube" title and a
  generic description in the wrong language, because YouTube served the
  preview fetcher a placeholder page instead of the video. Video previews now
  come from YouTube's own metadata service and show the real title and
  channel name — and when that lookup fails, chalk shows no card rather than
  a wrong one.
- **On phones, the room name now stays visible while you read.** The channel
  or DM title used to sit at the very top of the message history and scroll
  away with it, so mid-conversation there was no way to tell which room —
  or whose direct chat — you were looking at. It now stays pinned above the
  messages, and a very long channel name shortens with an ellipsis instead
  of wrapping the pinned bar over several lines.
- **iPhones no longer zoom the whole page when you tap into a field.** iOS
  Safari auto-zooms any input smaller than 16px and never zooms back out —
  tapping the message box, the sign-in form, the channel-create dialog, or
  the search fields left the page stuck zoomed-in. Every field on a phone
  now renders at 16px, and rotating to landscape no longer inflates text
  unpredictably.

## v0.4.9 — 31 July 2026 — One-click friends and edits that reach back

### Added
- **A "+" next to the friends header lists everyone on the server, addable
  in one click.** Like the channels "+", but for people: it opens the
  friends panel's add tab, which now shows the whole server directory —
  people you've already friended or have a pending request with are marked,
  everyone else has an add button. No more typing an exact username to find
  someone.

### Changed
- **Any of your recent messages can be edited from its menu, not just the
  latest.** The row menu's "Edit" used to appear only on your single most
  recent message, so a typo two messages back was stuck. It now appears on
  every message of yours still inside the 15-minute edit window. Cursor-up in
  an empty composer still jumps to your latest message.

## v0.4.8 — 31 July 2026 — Link previews without the leaks

### Added
- **Links from YouTube and Steam can now unfurl into preview cards.** Paste
  a link from a whitelisted site into the composer and chalk offers a card —
  title, description, thumbnail — that you can inspect and remove before
  sending; everyone then sees the card instead of a bare URL. Built the
  privacy-careful way: it's opt-in (nothing happens until you say yes), only
  *your* self-hosted server ever fetches the page, and the finished preview
  travels inside the end-to-end-encrypted message — the people you send it to
  fetch nothing and are revealed to no one. The card always shows the real
  destination host, since the rest of a preview is the sender's word. In
  settings you can add your own sites to the whitelist, drop the defaults,
  or hide incoming cards altogether; server admins can change the default
  whitelist or switch the feature off for everyone.

## v0.4.7 — 30 July 2026 — Mention autocomplete and a calmer start

### Added
- **Typing `@` now suggests who to mention.** The composer pops up a list
  of the channel's members as soon as you type `@`, narrowing as you keep
  typing — arrow keys or the mouse to pick, Enter or Tab to complete, Escape
  to dismiss. Mentions themselves already worked (a message naming
  `@your_handle` highlights it and marks the channel), but you had to know a
  member's exact handle and type it blind; now the roster comes to you. Works
  in thread replies and while editing a message, too.

### Changed
- **Chalk now starts in the parking lot.** Opening or reloading chalk used
  to drop you straight into a conversation of its own choosing (whichever
  one was created most recently). It now lands on the parking lot screen —
  nothing on display until you pick a channel.

## v0.4.6 — 30 July 2026 — Scrollback reaches all the way back

### Changed
- **Loading older messages is faster in thread-heavy channels.** Each
  "page" of scrollback now brings in a full screen of actual conversation
  instead of sometimes only a message or two — thread replies no longer
  count against what a page can carry.

### Fixed
- **Old messages are reachable again in busy channels.** Scrolling to the
  top of a conversation now loads what came before, page by page, until
  "beginning of channel" says there is nothing older. Channels with lively
  threads used to show only a few minutes of history with no way back —
  each thread reply silently ate a slot in the one page of history that
  ever loaded. The feed also tops itself up automatically when a
  thread-heavy stretch would otherwise leave it near-empty.

---

## v0.4.5 — 30 July 2026 — Channel groups and a roster filter

### Added
- **File a channel under whatever group you like.** The channel's
  right-click menu now has a "group" field: pick one of your existing
  groups or type a new one, and the channel moves there — in your sidebar
  only, on all your devices; everyone else keeps the creator's suggestion.
  A reset button puts it back where the creator filed it.
- **The channel list can fold into groups.** Once your channels live in
  more than one group, the sidebar shows them under collapsible headers —
  click a header to fold a group away, and a dot on the folded header
  still tells you something unread is inside. Which groups you keep
  folded is remembered per device, the filter box always searches across
  all of them, and you can turn grouping off entirely in settings under
  "channel list".
- **Channels can carry a group.** Creating a channel now has an optional
  "group" field — a suggestion for how the channel should be grouped in
  the sidebar. Pick an existing group from the list or type a new one;
  leaving it empty files the channel under "General", where all existing
  channels live too. (Grouped display in the sidebar is coming next; for
  now the group is just remembered.)
- **Filter for a long channel list.** When the sidebar's channel list grows
  past a handful of entries, a filter box appears above it — type a few
  letters and only matching channels stay visible, the same way the friends
  list already works.

## v0.4.4 — 30 July 2026 — Background blur and the parking lot

### Added
- **Somewhere to put chalk when someone walks up behind you.** There's a new
  row in the sidebar, between your friends and your threads, called "Parking
  Lot". Click it and the conversation is gone: no messages, no names, no
  half-typed line in the box — just the chalk mark drifting on an empty field.
  Chalk stays open and connected the whole time, so a call keeps running and
  nobody you're talking to sees you leave. Click any channel to come back
  exactly where you were, draft and all.

  While you're parked, nothing gets marked read and no notification pops up
  with a message in it — a sound still tells you something arrived, without
  saying what. It also survives a reload, so refreshing the page doesn't drop
  you back into the last conversation you had open.

  You can call it something other than "Parking Lot" in settings, and the name
  you pick follows you to your other devices. If you'd rather not have the row
  at all, the same place turns it off.
- **Blur your background on video calls.** There's a "blur my background"
  switch under the camera picker in settings, with a preview button beside it
  so you can see exactly what your camera is about to send before you send it —
  no need to be in a call to set it up, and the preview shows the real thing,
  blur and all. Turn it on and the room behind you goes soft while you stay
  sharp — mid-call, without the picture dropping for anyone watching. It's a
  per-machine setting, so blurring on the desktop doesn't turn it on for your
  phone.

  Where your camera or operating system can blur by itself, chalk lets it —
  that costs nothing and looks better. Everywhere else chalk does it in your
  browser, which means downloading about 3.7 MB the first time you switch it
  on (cached from then on) and using a noticeable amount of processor while
  your camera is on. Nothing about it leaves your machine: the picture is
  separated from the background on your own device, before anything is
  encrypted, and no part of it is ever sent anywhere.

  On a machine that struggles, blur gets out of the way rather than ruining
  the call: it quietly does less work per second — which at worst makes the
  edge around you lag a little — instead of letting your video turn choppy for
  everyone watching. If it still can't keep up it switches itself off and says
  so, and the same goes if it can't start at all. You are always told when
  your camera is unblurred rather than left to guess.

### Fixed
- **The threads marker now keeps up with the threads.** It was a number the
  server worked out when the list was last fetched, so it lagged in both
  directions: a reply landing in a thread you're part of didn't light it up
  until minutes later, and reading that thread didn't put it out. Both now
  happen as they occur, on this device and on your others.

---

## v0.4.3 — 29 July 2026 — Unread indicators and browser hardening

### Added
- **Mark every thread read without reading them.** The threads list has a
  "mark all read" button in its top right. It clears the unread mark on the
  threads it is showing you — so with a filter typed in, it clears only what
  matches — and, like reading a thread, it clears them on your other devices
  too.

### Changed
- **A voice channel's chat no longer nags you from outside the call.** The
  unread dot on a voice channel, and its share of the count on the tab, now
  only appear while you are actually in that room. Text typed during a call is
  destroyed when the call ends, so from the outside there was never anything
  there to go and read.
- **The browser is now told exactly where chalk is allowed to talk.** Every
  page chalk serves carries a policy pinning scripts, styles, fonts and
  network connections to your own server, so nothing that ships inside chalk
  can quietly reach a third party — and a page can no longer be embedded in a
  frame by another site. The one deliberate exception is Giphy: a GIF still
  loads from Giphy's own servers, for the people who turned Giphy on and for
  nobody else. Chalk also stops handing your address to sites you click
  through to, which matters most for the links that carry a one-time token —
  an invite, or an admin claim.

### Fixed
- **An unread dot on a voice channel could outlive the call it belonged to.**
  When everyone left and the call's chat was destroyed, the dot could come
  back on the next reconnect — pointing at a channel with nothing in it, and
  refusing to clear. Emptying the room now marks it read for everybody.
- **Reading a thread left the threads dot sitting there.** The unread marker
  beside "threads" only caught up the next time you opened the list, so
  clearing it appeared to take two visits. It now updates as soon as a thread
  is read, here or on another device.

---

## v0.4.2 — 28 July 2026 — Voice devices and mic tuning

### Added
- **Pick your camera and your speakers, not just your microphone.** The
  settings dialog behind the ⚙ beside the mute button now has a camera picker
  and an output picker alongside the input one. Both appear only when there is
  more than one of that kind plugged in — one webcam and one set of speakers
  needs no choosing. Switching camera works mid-call: the people watching see
  the new one without the call dropping or so much as a black frame. The
  output choice moves call audio *and* notification sounds to that device, so
  a call can live in your headset while the rest of the machine keeps its
  speakers. Choosing an output needs a browser that supports it — Chrome and
  Edge do, Firefox and Safari don't, and there the picker stays hidden rather
  than pretending. Like the microphone, these stay on this computer: they name
  sockets that don't exist on your other machines.

### Changed
- **The microphone dialog is now "voice & video".** Same dialog, same place —
  it just holds more than the microphone.
- **You set the "when i speak" thresholds by dragging them on the level
  meter now.** The two marks that decide when your mic opens and closes are
  handles on the meter itself — drag them to sit either side of where your
  voice lands, instead of guessing a percentage on a separate slider. The
  meter is also drawn in decibels, so a normal speaking voice sits around the
  middle of the bar rather than squashed into the first centimetre, and small
  moves are actually small. Arrow keys nudge a mark once you've clicked it.
- **Automatic gain control now starts off.** Unless you turned it on
  yourself, chalk no longer lets the browser ride your input level. It was
  filling the pauses between sentences by winding the mic up until your
  keyboard and your fan were as loud as your voice — which is what made
  noise suppression look like it wasn't doing anything — and it kept moving
  the floor that the "when i speak" marks are set against. Set your input
  volume once with the meter instead.

### Fixed
- **The microphone sliders no longer lag behind your finger.** Input volume
  and the thresholds used to jump to their new value only when you let go of
  the slider, and the meter's constant redraw made the whole dialog feel
  sticky while dragging. Everything tracks live now.
- **The meter's red "too loud" warning can actually appear.** It was set at a
  level no real microphone signal reaches, so a clipping input looked
  perfectly fine.

---

## v0.4.1 — 28 July 2026 — A VS Code light theme

### Added
- **A VS Code light theme.** The theme picker now has "vscode-light": pure
  white ground, black text, and the familiar VS Code status-bar blue as the
  accent — for people who want chalk to match their editor.

---

## v0.4.0 — 27 July 2026 — Notifications get rules

### Added
- **New notification sounds for things that aren't messages.** Someone
  starting a call in one of your voice channels, being added to a channel,
  receiving a friend request, and a proposal opening or resolving in a
  channel you're in each have their own chalk stroke now. Like every other
  sound, they stay quiet for whatever you're already looking at.
- **The tab blinks when something needs you.** Higher-priority
  notifications — mentions, DMs, thread replies, friend requests, channel
  invites — make a backgrounded chalk tab alternate its title with a ● marker
  until you come back to it. Do-not-disturb silences the blinking along with
  the sounds.
- **A notification rules panel, and desktop banners.** Profile →
  notifications → "notification rules…" opens the new panel: choose what each
  priority does (sound, desktop banner, blink), what priority each kind of
  event gets, and add per-person or per-channel overrides — mute a busy
  channel, or make one friend always break through. A person's rule beats
  their channel's, which beats the defaults. Desktop banners show the
  decrypted sender and preview (rendered locally by your OS — nothing leaves
  the device), click through to the right channel or thread, collapse to one
  per channel, and disappear on their own once you've read the thing anywhere,
  including on another device. Banners need a one-time browser permission,
  asked from the panel, and are desktop-only.
- **Right-click to set notification priority.** Right-click (or long-press) a
  friend or a channel in the sidebar to set their notification priority — or
  mute them — on the spot. It makes the same rule the panel does: anything set
  from the sidebar shows up under notification rules, where it can be changed
  or removed. The friend menu now also opens for friends without a nick color
  set up.
- **Notification rules follow you across devices — encrypted.** Priorities
  and per-person/per-channel rules set on one device now appear on your
  others. The rules name who and what you've singled out, so unlike the theme
  they never reach the server readably: they're encrypted on your device with
  a key derived from your identity, and the server only ever stores
  ciphertext. Sound volume, do-not-disturb, and chalk's own noises stay
  per-device, as before.
- **An unread count on the tab.** The title shows "(n) chalk" — counting
  unread DMs, channels you were mentioned in, unread threads you're part of,
  and open friend requests — and the app icon carries the same number where
  chalk is installed as an app. It clears by itself as things get read,
  including on your other devices, and stays visible under do-not-disturb:
  silencing interruptions doesn't hide what's waiting.

### Changed
- **Chat notifications are now driven by priority rules.** Every notification
  (mentions, DMs, thread replies, channel messages, calls, and the new event
  sounds) is assigned a priority, and the priority decides what happens —
  sound, desktop banner, tab blink, or nothing at all. Any chat sound you had
  switched off carries over as muted. The per-category checkboxes in profile →
  notifications now cover only chalk's own noises (connection, send
  confirmation, errors, friends coming online); the chat and event types are
  configured in the notification rules panel.

---

## v0.3.54 — 27 July 2026 — Threads catch up

### Added
- **Thread replies get the full composer.** The reply box in a thread now has
  the same tools as the channel composer: attach files, paste a screenshot,
  drag-and-drop, GIFs and the emoji picker — and it lines up with the main
  composer instead of sitting in its own differently-padded box. A reply that
  fails to send also keeps its text now instead of silently losing it.
- **Threads have titles now.** A thread is titled by the message it was
  started on: the title heads the thread panel and each row in the threads
  list, so you can tell threads apart without opening them. A thread started
  on an image or file with no text is titled by that instead — "[image]" or
  "[file]" (with a count when there are several), and the thread panel shows
  the filename, like "image: cat.png". (Titles are derived on your device
  from the decrypted message — the server still never sees them.)
- **"show message" in a thread jumps to where it started.** The thread
  panel's header has a new "show message" button that scrolls the channel to
  the original message and highlights it — loading older history first if
  the message is further back than what's on screen.
- **New theme: exchalk.** A true-black theme in the style of the big
  corporate meetings app's dark mode — black window, dark-grey panels,
  sky-blue links and a gold favorites accent. Pick it under profile →
  appearance.

### Changed
- **The threads button moved into the sidebar.** It now sits between friends
  and channels instead of in the top bar, so everything that can show an
  unread dot is in one place on the left.
- **The "⧉ popout" button is gone from the header.** It opened chalk in a
  popup window that didn't work reliably. For a dedicated chalk window,
  install chalk as an app instead (your browser's install option — chalk is
  a PWA).
- **The voice panel fades while you're not in a call.** The mute, deafen,
  camera, share and settings buttons in the bottom-left corner now sit
  semi-transparent when idle — visible, but no longer competing for
  attention — and return to full strength on hover or when you join a call.

### Fixed
- **Text sent with an image is visible again.** Sending a message with both
  an attachment and typed text drew the image over the text line in
  desktop-width windows, so the caption looked lost — it now shows above
  the image.

## v0.3.53 — 27 July 2026 — One place for call controls

### Changed
- **One set of call controls instead of two.** Mute, camera and leave no
  longer repeat under the video: the always-visible voice panel in the
  bottom-left corner is now the one place for them, and screen sharing moved
  there too (it lights up while you're sharing, and is greyed out until
  you're in a call). Under the video only the call timer, the share quality
  modes and the debug drawer remain.
- **The settings button in the voice panel now looks like a gear.** It used
  to read as a sun.

## v0.3.52 — 27 July 2026 — No more vanishing messages, kinder browser errors, and a darker darkord

### Changed
- **Darkord got darker.** The whole theme drops one more shade: the
  background now sits below Discord's darkest grey, with the sidebar and
  panels stepping down to match, so the depth between surfaces looks the
  same — just deeper.

### Fixed
- **A message can no longer vanish when sent at the wrong moment.** Hitting
  Enter just as the connection dropped — or before this channel's encryption
  key had arrived — cleared the box but sent nothing, and the text was simply
  gone. The message now comes back into the box so it can be sent again.
- **Typing Japanese, Chinese or Korean no longer sends half-finished words.**
  Pressing Enter to pick a candidate from the input method sent whatever was
  in the box mid-composition. Enter now only sends once the word is committed;
  the same applies to the add-friend box, and automatic emoticon replacement
  no longer garbles text while it is being composed.
- **chalk now loads in private browsing and over plain http.** Browsers that
  block site storage, or a server reached over http instead of https, made the
  app fail before anything appeared on screen.
- **Browsers too old for chalk's encryption now get told so.** On such a
  browser (Safari before 17, Firefox before 132, Chrome/Edge before 137),
  entering a perfectly correct recovery phrase failed with a generic error
  that looked like a typo. There is now a clear message naming the browser
  versions that work — and pointing out when the real problem is a plain-http
  address.
- **Thread previews no longer get stuck loading.** Opening the threads panel
  at the wrong moment, or clicking "show more", could leave rows on the grey
  loading shimmer forever; they now fill in.
- **Picking a friend's colour finally works on phones.** Long-pressing a
  friend in the roster opened the colour menu and instantly closed it again,
  and on iPhones the press also popped the text-selection bubble. The menu
  now stays open.

## v0.3.51 — 27 July 2026 — Darkord theme, azeroth greens, and a matching status light

### Added
- **New theme: darkord.** The familiar dark chat-app look — cool grey
  surfaces with a blurple accent — tuned one shade darker across the board.
  Available in the theme picker in your profile.

### Changed
- **The azeroth theme got its green.** The ground was a brown tavern black
  with nothing green anywhere; it is now a forest-dark green, and links and
  active items use the uncommon-item green instead of rare blue. Quest gold
  is still the emphasis color and the gilded frames stay.

### Fixed
- **Your own status light now matches everyone else's.** The dot in the
  online/away pill at the top took its color from the theme — dark in light
  themes, white in dark ones — instead of the fixed status colors. It is now
  green when online, amber when away, and a hollow grey ring when offline,
  the same in every theme, just like the dots next to your friends.

## v0.3.50 — 27 July 2026 — Thread search inside threads and instant previews

### Fixed
- **The thread filter now searches inside threads.** Typing in the active-threads
  panel only matched what each row already displayed — the channel, who replied
  last, and the two one-line previews — so a word that appeared anywhere else in
  a thread found nothing, and threads you were looking for silently disappeared
  from the list. The filter now matches every message of a thread your device
  has seen (encryption means it can only ever search what was decrypted here),
  and a matching row shows the line that matched, with who wrote it, instead of
  an unrelated newest reply.
- **Thread rows no longer show a blank shimmer for messages you already have.**
  A row in the active-threads panel could sit on a loading placeholder even
  though the newest reply was already on your screen in the thread itself; the
  reply you hold is now shown right away.

## v0.3.49 — 27 July 2026 — Name colours everywhere and calmer away detection

### Changed
- **Away is much slower to trigger.** All three of the "are you still there"
  timers have been relaxed: a tab in the background now waits two minutes
  instead of one, chalk visible but not the focused window waits five minutes
  instead of two, and chalk in front of you with nothing typed or clicked waits
  thirty-five minutes instead of ten. Reading a long thread, sitting in a call,
  or keeping chalk beside your work no longer shows you away. A locked screen
  or a system-wide idle signal still marks you away immediately.

### Fixed
- **Online and away now look the same in every theme.** The status light took
  its colour from the theme, so "online" showed up orange, red or blue
  depending on which one you were using — and on LCARS online and away were
  both amber and near-impossible to tell apart. Online is now always green,
  away always amber, and offline always a plain hollow ring, whichever theme
  you pick. Your own status in the bottom bar matches.
- **Name colours were ignored entirely in some browsers.** On affected clients
  every name in chat came out the same blue no matter what was picked — the
  automatic colours, your own colour, and anything chosen from the roster
  picker all collapsed to one shade, including the little preview dot in the
  picker itself. Names now carry their colour in a way every browser applies,
  and still shift with the theme so they stay readable on light and dark
  grounds.
- **Name colours now show up outside the chat feed.** Picking a colour for
  someone (right-click or long-press them in the roster) only recoloured their
  name on their messages — in the roster, the occupant list under a voice
  channel, and the members panel they stayed the plain theme colour, so the
  pick looked like it hadn't taken. Those places now use the same colour as
  chat, including your own colour on rows that read as "you". Turning name
  colouring off in your profile clears the tint everywhere, as before.

---

## v0.3.48 — 26 July 2026 — Thread filtering and multi-window video popouts

### Added
- **The threads panel can be filtered.** A box at the top of the panel narrows
  the list as you type, matching the channel name, who replied, and the preview
  text shown on each row. Type more than one word to narrow further — all of
  them have to match, in any order. Escape clears the filter; a second Escape
  closes the panel. The filter never leaves your device, so it only covers the
  threads the panel has loaded and the previews it can show, not every reply
  inside a thread.

### Changed
- **Pop out as many call videos as you like.** The pop-out button used to be on
  the big tile only, and a second pop-out replaced the first — so you could
  watch one thing outside the app and no more. Every tile with live video now
  carries the button, including the small ones in the strip, and each one opens
  a window of its own: three faces and a screen share can sit side by side while
  you read another channel. The button turns into a close button for a tile
  that is already out, and the windows tidy themselves up — a window closes when
  its camera goes off or its share stops, and all of them close when you leave
  the call.
- **Older threads now fade in the threads panel.** Rows dim in steps as their
  last reply ages — ten minutes, an hour, two hours, eight hours, a day, a week
  — so a conversation still going stands out from one that stopped yesterday
  instead of both looking the same in a sorted list. Hovering or tabbing to a
  row brings it back to full strength.

### Fixed
- **The call controls stay reachable in a busy voice channel.** With a camera or
  a screen share on, a filling scratchpad used to push mute, camera, share and
  the rest of the call bar out of sight below the video — the picture was all
  that was left. The video now gives up height instead, so the controls under it
  stay put no matter how tall the call or how full the text.
- **The "… is typing" line no longer crowds the message box.** Its row was
  exactly as tall as the text in it, which clipped the tops and tails of letters
  and left it sitting against the box below. It now has room of its own.

---

## v0.3.47 — 26 July 2026 — Reload prompt when the server updates

### Added
- **chalk notices when the server has been updated underneath you.** A tab left
  open across an update keeps running the version it started with, which is how
  you end up with one person seeing a feature nobody else has. A "new version ·
  reload" button now appears next to the connection status when the server comes
  back on a newer build; one click puts that tab on it. Dismiss it if you would
  rather finish what you were doing — it comes back the next time the server is
  updated, and it stays away if the server restarts without changing version.
- **A restart is labelled as one.** When the server is going down it tells every
  connected tab first, so the short disconnect that follows reads "server
  restarting" instead of showing a bare error code.

---

## v0.3.46 — 26 July 2026 — Voice scratchpad, video popout and away detection

### Added
- **Voice channels have a scratchpad now.** The text in a voice channel is
  meant for the call and nothing else: it shows only as much as fits between
  the call and the message box, older lines slide off the top and are gone, and
  the whole thing is deleted — for everyone, and off the server — the moment
  the last person leaves the room. It is the place for a link, a quick line
  someone is talking over, or a GIF, not for anything you want to read back
  tomorrow. The rule is written under the call so nobody has to find it out the
  hard way.
- **Pop a video or a shared screen out to watch it larger.** The tile you are
  focused on has a "popout" button. In Chrome, Edge and Brave it opens in a
  small window of its own that floats over your other apps, so you can follow
  someone's screen share while working in front of it; in Firefox and Safari it
  fills the chalk window instead, with a fullscreen button, and Escape or a
  click outside puts it back.
- **chalk can tell reading from having left.** In Chrome and Edge it asks once,
  on your first click, whether it may see when you stop touching the computer —
  not what you do, only whether you are doing anything, and whether the screen
  is locked. Say yes and reading a long thread no longer makes you look away,
  while locking your screen shows you as away straight off. Say no and nothing
  breaks; chalk falls back to guessing from the chalk window. Either way it is a
  switch under "away detection" in your profile, it is set per device, and none
  of it is sent anywhere. Firefox and Safari do not offer this at all, so the
  switch is not shown there.

### Changed
- **"Away" now means away from the machine, not away from the tab.** Auto
  presence used to look only at whether the chalk tab was on screen, so leaving
  chalk open beside the app you were actually working in — or walking off with
  it in front of a locked screen — showed you online indefinitely. It now
  watches for typing and mouse movement and whether the window has focus as
  well. Hiding the tab still takes a minute to count, so flipping tabs does not
  make your dot flicker for everyone.

### Fixed
- **Messages that arrived while you were away from your desk are no longer
  silent.** chalk keeps quiet for the channel you are already reading, but it
  was treating "that channel is on screen" as proof you were reading it — so the
  one time you most wanted a sound, with the right channel open and nobody in
  front of it, was the one time you got none.

---

## v0.3.45 — 26 July 2026 — Voice controls, microphone settings and typing indicators

### Added
- **Mute, deafen and camera are always within reach — and they stick.** A panel
  of voice controls now sits at the bottom left, under your channel list,
  whether or not you are in a call. They are not just for the call you are in:
  whatever they show is how you join the next room. Mute yourself before you
  walk in and you arrive muted; turn the camera on and you arrive with video,
  instead of joining live and scrambling for the button. They stay put across
  leaving a room, dropped connections and page reloads. The mute and deafen
  buttons that used to be in the "voice connected" panel are gone, since they
  now sit directly below it and did the same thing.
- **Microphone settings have a dialog of their own.** Input device, level and
  meter, when to transmit, and the voice keys are now behind the ⚙ next to the
  mute button — where you already are when nobody can hear you — rather than
  three quarters of the way down the profile panel. The profile panel still
  points you to it. Everything in it except the chosen input device now follows
  your account, so a second computer starts from your settings instead of a
  blank slate; the device stays put, since it names a socket on one machine.
  "When to transmit" is a dropdown now rather than four stacked cards, so the
  level meter is no longer pushed off the screen by them.
- **You can see when someone is writing to you.** A line above the message box
  says "alice is typing...", naming up to five people at once — and if more
  than five of you are going at it, it gives up and says the keyboards are on
  fire. A name disappears a few seconds after the person stops, or the moment
  their message lands. Threads don't have this yet. If you'd rather not take
  part, turn "show who is typing" off in your profile: it works both ways, so
  you stop seeing it and nobody sees it about you either.
- **A "threads" list, so replies stop slipping past you.** A new button in the
  status bar opens every thread worth your attention across all your channels,
  with a dot when one of them needs you. It has two groups: *needs you* — a
  thread you took part in, or one where somebody wrote your name, that has a
  reply you have not read — and *also active*, anything else that has been
  replied to recently. Each row shows the channel, who replied last, how many
  replies there are and a one-line preview; clicking it jumps straight into the
  thread. A thread you took part in and never read is listed however long ago it
  went quiet, so nothing is quietly dropped for being old. Self-hosters can
  change what counts as "recent" from the default two days with
  `CHALK_THREAD_ACTIVE_WINDOW_HOURS`, or `chalkctl init
  --thread-active-window-hours`.

### Changed
- **The attach, GIF and emoji buttons moved next to the message box.** They
  used to sit at the bottom of the channel list, a screen's width from the
  field they act on, and took up a whole column to do it. They are now a small
  block against the left edge of the box you type in. They also show as icons
  by default instead of the words FILE / GIF / EMOJI, since the block would
  otherwise be three times as wide; if you preferred the words, the composer
  buttons setting in your profile still has them.
- **The cursor is already in the message box when you open a channel.** Picking
  a channel puts the caret in the composer, so you can start typing straight
  away instead of clicking into the box first; if the channel is still
  unlocking its encryption, the cursor lands there the moment it is ready.
  Opening a thread does the same for the reply box, and closing the thread
  hands the cursor back to the channel's composer. On phones nothing is
  focused automatically, so the on-screen keyboard stays out of the way until
  you tap.
- **Opening a channel is faster, and stays fast as history grows.** Loading a
  conversation used to re-count every reply in every thread on the whole server
  each time, so it got slower for everyone as the server filled up. It now looks
  up what it needs directly.

### Fixed
- **Calls now work from networks that block plain UDP.** Your browser was only
  ever told how to reach the relay over UDP, so on a connection that blocks it —
  many company and hotel networks — a call sat at "connecting" for forty seconds
  and then gave up, with no fallback to try. Calls now also offer the relay over
  TCP, which those networks do let through.
- **The relay server was running on its own defaults, ignoring its settings.**
  Everything a self-hoster configured for the relay — the address it hands out,
  the range of ports it may use, whether it logs anything — was written to a file
  the relay could not read, so it quietly used built-in defaults instead. That
  could leave calls unable to connect at all, and left almost nothing in the logs
  to explain why. Every setting is now applied directly and is visible in
  `systemctl cat chalk-coturn`. Self-hosters should re-run
  `chalkctl reconfigure-turn` to pick this up, and open the wider relay port
  range it now uses (49160-49999/udp) — the range was previously 41 ports for the
  whole server, which calls could exhaust.
- **Threads you have read stay read on your other devices.** Read a thread on
  your phone and the "new replies" badge stayed lit on your laptop forever, with
  nothing that would ever clear it — each device kept its own private idea of
  what you had seen, and a fresh browser treated every thread you had ever read
  as new again. Which threads you have read now follows you between devices, and
  clearing a badge in one place clears it everywhere.
- **The voice connection panel no longer spills over the message list.** With a
  narrow sidebar, the mute, deafen and leave buttons at the bottom left ran off
  the edge of the column and sat on top of the conversation. They now shrink to
  single letters — `m`, `d`, `l`, still colour-coded and with the full wording
  on hover — and grow back to words once the sidebar is wide enough to hold
  them.
- **Voice channels join automatically the first time too.** Opening a voice
  channel you had never visited before showed a "join voice" button instead of
  connecting right away — only a later visit, once you had already opened that
  room once, joined automatically on click. Every visit now behaves the same
  way: picking a voice channel joins it as soon as it's ready, first time or
  not.

---

## v0.3.42 — 26 July 2026 — Composer, emoticons and message actions

### Added
- **Typed emoticons become emoji.** Type `:)` and you get 😀, the way chat
  clients did it before the web — along with `;)`, `:D`, `:P`, `:(`, `<3`,
  `8-)` and a couple of dozen more. It only fires on an emoticon typed on its
  own, so pasted links and "see step 8)" are left alone, and backspace right
  after a swap puts the characters back when you meant the punctuation. Turn it
  off under chat settings in your profile.
- **Keyboard shortcuts for the composer buttons.** `ctrl+e` opens the emoji
  picker, `ctrl+g` the GIF picker, and `ctrl+shift+f` the file dialog (`⌘` on a
  Mac). The new `?` button next to them lists every composer key, including the
  ones nobody finds on their own: shift+enter for a new line, cursor-up to edit
  your last message.
- **Links in messages are clickable.** Paste an address starting with `http://`
  or `https://` and it becomes a link that opens in your browser, in a new tab
  — or in your default browser if you run chalk as an installed app or in a
  pop-out window. A full stop or a closing bracket at the end of the sentence
  stays out of the link, and a bracket that belongs to the address keeps it.
  Only web addresses are ever linked; anything else stays as plain text.
- **Network controls in the call's debug panel.** The debug button in a voice
  call now has three switches for how your connection is routed: *relay only*
  sends everything through the server's relay instead of straight to the other
  people — it hides your address from them and gets through networks that block
  direct connections; *ipv4 only* ignores IPv6 paths, for a machine whose IPv6
  looks available but never connects; *no lan* keeps a call off the local
  network shortcut. The panel shows which routing is actually in force,
  including when the server requires the relay for everyone, and a *rejoin*
  button applies a routing change to the room you are already in. The settings
  stay on that device and travel into the copied diagnostics report.

### Changed
- **Everything you can do to a message is now in one menu.** Right-click a
  message — or click the small `⋮` that appears in the left margin when you
  hover a line, or press and hold on a phone — and you get a row of one-click
  reactions, the full emoji picker, reply in thread, copy the text, and edit or
  delete where those are yours to do. The strip of buttons that used to float
  over the right-hand end of a message is gone. Hovering a message and pressing
  `r` opens the same menu. Right-clicking a link, an image or text you have
  selected still gives you the browser's own menu.
- **The composer got out of its own way.** The message box now sits directly
  under the messages, with the file, GIF and emoji buttons moved down beside it
  into the roster's column instead of stacked above the field. Send is a small
  button parked at the bottom corner rather than a full-height slab — enter
  still sends. On a phone the buttons sit under the box instead.
- **Editing a message looks like editing a message.** Pressing cursor-up to fix
  your last line now frames the whole box in the accent colour and turns the
  button into a matching "save", so an edit you started by accident is obvious
  before you hit enter.
- **Calls use IPv6 again.** Every call quietly dropped IPv6 paths to work
  around one machine with a broken IPv6 interface, which penalised everyone on
  a working IPv6 network. Calls now use whatever paths your network offers, and
  the workaround is the *ipv4 only* switch in the call debug panel for anyone
  who still needs it.

### Fixed
- **Message actions no longer sit on top of the message.** The old hover
  buttons covered the end of the first line of anything long enough to reach
  them, and the "more" menu was cut off by the bottom edge of the conversation
  when you opened it on the last message in a channel. The new menu opens where
  your pointer is and moves itself to stay on screen.

---

## v0.3.41 — 26 July 2026 — Microphone settings

### Added
- **Microphone settings.** There's a microphone section in your profile now.
  Pick which mic to use when you have more than one, set the input volume by
  hand when yours is too quiet or too hot, and switch echo cancellation, noise
  suppression and automatic gain control on or off. Press test to watch a level
  meter while you talk — drag the volume until you're filling most of the bar
  without turning it red. Everything applies to a call you're already in, so
  you can fix a mic mid-conversation without leaving and rejoining, and the
  settings stay on the device rather than following you between machines.
- **Choose when your mic transmits.** Four options, in the same place: always
  on (what chalk did until now, and still the default), open when you speak,
  push to talk, or push to mute. "When I speak" gives you two marks you drag
  onto the level meter — one for where your voice sits, one for where the room
  sits — so a pause mid-sentence doesn't cut you off, plus a setting for how
  long to keep sending after you stop so your last syllable survives. A dot
  next to the mute button shows when you're actually being heard.
- **Keys for talking, muting and deafening.** Bind your own: hold-to-talk (or
  hold-to-mute), a mute toggle, and deafen, which silences everyone at once and
  mutes you along with them. Unmuting brings your ears back too. Note that keys
  only reach chalk while a chalk tab is the window in front — a web page can't
  claim a key from the rest of your system, so push to talk won't work from
  inside a fullscreen game.

---

## v0.3.40 — 26 July 2026 — Notification sounds

### Added
- **chalk makes a sound now.** A message, a mention, a DM, a reply in one of
  your threads — each one is a short stroke of chalk on a board, pitched so you
  can tell them apart without looking. It stays quiet for the channel you're
  already reading, never fires more than once every couple of seconds, and can't
  make a noise at all until you've clicked something, so a tab left open
  overnight stays silent. Under notifications in your profile you can set the
  volume, choose what makes a sound, hear each one before you decide, and switch
  on do-not-disturb. There are sounds for your own connection dropping, a friend
  coming online and send confirmations too, switched off to begin with. The
  settings stay on the device instead of following you around, so your phone and
  your desktop can disagree.

---

## v0.3.29 — 26 July 2026 — Two new themes

### Added
- **New "warmwhite" theme.** A dark graphite channel rail beside a warm
  near-white page, with black titles and a blue accent on links and controls.
  Pick it under appearance in your profile.
- **New "azeroth" theme.** Quest gold and bronze frames on a tavern-dark
  ground, with the rest of the palette borrowed from where those colors come
  from: green for online, orange for warnings, blue for links.

---

## v0.3.28 — 25 July 2026 — Version badge and the blade-runner theme

### Added
- **New "blade-runner" theme.** Neon scarlet on a smoky black city ground,
  with teal links and a soft red glow on emphasis. Pick it under appearance in
  your profile; like every theme, it follows you across devices.
- **The version you're running is shown in the app.** It sits next to the
  chalk wordmark in the header, and under "about" in your profile; clicking it
  opens the changelog for that exact build. Development builds read "dev" and
  link to the latest changelog instead.
- **React without opening a menu.** A react button sits in the row actions,
  and pressing `r` while hovering a message opens the picker.

### Fixed
- **Being added to a channel works without a reload.** Two problems, both
  gone: members showed up as UUID fragments (sender names, roster and mention
  highlighting) until the next reconnect, and a channel could sit on "waiting
  for key" forever if you asked for your key a moment before the inviter
  deposited it. The server now sends handles with the channel, and the client
  retries the key as soon as it lands.

---

## v0.3.27 — 25 July 2026 — Edit and react

### Added
- **Emoji reactions.** React to any message; chips with a tally appear under
  it, and reactions on older messages are fetched as you scroll back.
  Reactions are end-to-end encrypted like everything else, per user.
- **Edit your own messages.** Press cursor-up to edit the last one you sent,
  or use the row menu. Edited messages are marked `(edited)`. The window is
  15 minutes from when the message was sent, and only the author can edit —
  there is deliberately no owner override and no vote: deleting is a
  moderation action a channel can have opinions about, putting words in
  someone's mouth is not. A deleted message can't be edited back into
  existence.

---

## v0.3.20 – v0.3.26 — 25 July 2026 — Mobile, unread tracking, deletion, PWA

### Added
- **Mobile layout.** A roster drawer, stacked message rows, safe-area insets
  for notched screens, and compact row actions that fit a narrow screen.
- **Unread tracking.** Per-channel read cursors that sync across your
  devices, unread and mention dots in the sidebar, a "new messages" divider
  in the feed, and landing on the first unread message when you open a
  channel. Mentions are detected client-side, so the server never needs your
  plaintext.
- **Message deletion, with rules.** Your own messages are always yours to
  delete, in any channel. Someone else's follows the channel's governance
  mode: the owner deletes unilaterally in dictator mode (confirmed twice,
  since it erases another member's words), and in democratic mode any member
  can open a proposal the channel votes on. The same rules apply in threads.
- **Reading comfort.** Resizable sidebar with a remembered width, per-device
  font family and text size (Hack is bundled, no network fetch), and an LCARS
  theme.
- **Installable app.** chalk logo in the header, app icons and a web manifest,
  so it installs as a PWA; the pop-out window now recognises itself reliably
  and hides its own pop-out button.

### Fixed
- **You no longer appear offline while you're online.** A closing tab could
  delete the presence row a newer connection had just claimed, presence
  counted devices instead of connections (so a second tab closing took you
  offline), and after another instance reclaimed a dead one, nothing
  re-asserted presence for the connections still open. All three fixed;
  hiding a tab now debounces before marking you away.
- **The view stops jumping** while images finish loading when you land in a
  channel.
- Full-width attachments keep the right-hand gutter instead of running to the
  window edge.
- The hover reply button shows in compact mode (delete already did).
- Modal dialogs have a real surface and readable contrast in every theme.

---

## v0.3.15 – v0.3.19 — 25 July 2026 — Passwords and two-factor (auth v2)

**Heads-up: this changes how everyone logs in.** Existing accounts are walked
through a migration wizard on their next sign-in.

### Changed
- **Sign in with a password and a 6-digit code.** Signup asks for a handle, a
  password (at least 20 characters across 4 character classes), a TOTP QR code
  to scan, and then shows you your two 24-word phrases. The password never
  leaves your browser — it's stretched with Argon2id and the server only sees
  a derived proof.
- **Two separate phrases, with separate jobs.** The *recovery phrase* gets you
  back into the account; the *encryption phrase* is your cryptographic
  identity and never leaves the client. Losing one does not cost you the
  other.
- **Passkeys are a convenience, not a bypass.** They still work, and they
  still ask for your TOTP code. Two-factor is mandatory on every path.
- **Recovery resets your login instead of performing it.** The old behaviour
  signed you in from the phrase alone: that skipped the second factor
  entirely and left you logged in but unable to change the password you'd
  forgotten. Now the phrase plus a live TOTP code sets a new password — or,
  if the authenticator is what you lost, clears TOTP so you can re-enrol
  through the session it mints.
- **Claiming the admin account** now uses a one-shot bootstrap token URL
  (`/?admin_token=…`, printed by `chalkctl init`), which stops working the
  moment the admin account has credentials. The old passkey-based bootstrap
  is gone.

### Added
- **Security panel** in your profile: change password, reset TOTP, relink the
  encryption phrase.

### Fixed
- **Passkeys synced across devices could refuse to log in** with a "Backup
  Eligible flag inconsistency" error, because the credential's backup flags
  weren't stored when it was registered. They're persisted and restored now.

---

## v0.3.0 – v0.3.14 — 22–23 July 2026 — Composer, message layout, duplicate messages

### Added
- **Emoji picker in the composer** — about 350 emoji in 8 categories with
  keyword search, so "lol" finds 😂 and "+1" finds 👍. Picks land at the
  caret (or replace the selection) instead of being appended, and the picker
  stays open for several picks.
- **Per-user nick colours**, stored as a hue so they stay readable when you
  switch themes. Everyone is auto-coloured from their handle; right-click or
  long-press a friend in the roster to pick or reset theirs.
- **Two themes:** snazzy-light (cool near-white, magenta accent) and
  tokyo-night.
- **Composer tool row** above the input — file, GIF, emoji — as text labels or
  icons, your choice. It no longer eats the width of the input field.
- **Pop-out button** that opens chalk in its own right-sized window.

### Fixed
- **Messages no longer appear twice.** Your own send could show up as both the
  local copy and the server's copy after a reconnect or a channel switch.
  Every send is now acknowledged to the sender with the stored message, so the
  local copy is retired exactly once no matter which path delivers the real
  one.
- **No more accidental second DM.** The new-channel dialog's "direct message
  (1:1)" checkbox could create a *second* DM with someone you already had one
  with — the new one starts empty, so the old conversation reads as "my
  messages are gone". The checkbox is gone, and asking for a DM that already
  exists returns the existing one.
- **Deploys take effect on the next page load.** Bundle filenames are
  content-hashed and cached immutably, so no more hard refresh after an
  update.
- Governance controls are hidden in DMs, where a vote between two people means
  nothing.
- **Message rows line up.** Timestamps align with the first line of a
  multi-line message instead of its middle; GIFs and attachments start at the
  body column instead of the row edge; the reply indicator and preview sit
  with the message they belong to; compact mode uses one font size throughout;
  the sender column is sized to the widest name in view (long names wrap), and
  shows your own handle rather than "you".

---

## v0.2.0 – v0.2.3 (plus ctl-v0.2.1 … ctl-v0.7.2) — 21–22 July 2026 — Deployment manager and voice fixes

### Added
- **`chalkctl` grew into a full deployment manager**: `init` seeds the admin
  identity and WebAuthn config so the deployment is loginable out of the box
  (with flags for the voice/attachment/Giphy knobs, plus `--force` and
  `--drop-db`), `up` / `down` / `status` for lifecycle, `images` to show what
  provenance the running image carries, `update` to verify, swap,
  health-check and roll back automatically, and `reconfigure-turn`. coturn
  runs on alpine, the external IPv4 address is detected automatically, and
  `-n` logs to stdout.
- **Images carry OCI provenance labels** (version, revision, build date), so
  `podman inspect` tells you exactly which commit is deployed.

### Fixed
- **Video stopped flickering** roughly once a second in calls — the video
  element was being torn down and rebuilt on every re-render instead of
  being reused.
- **Calls work on hosts with a VM or VPN bridge.** Non-routable IPv6 ULA
  candidates were being offered and failing TURN lookup; ICE now filters to
  IPv4.
- **Deployments come up on PostgreSQL 18**, which moved its data directory
  into a versioned subdirectory.
- **chalkd starts with the configuration it was given.** Quadlet expands
  `Environment=` before the env file is loaded, so any setting composed from
  another one collapsed to empty and the server failed to start; composed
  values are now written out literally, and secrets no longer round-trip
  through unit files at all (coturn reads its own config file).

---

## v0.1.0 — 20 July 2026 — First tagged release

- **Signed releases.** Multi-arch container image and `chalkctl` binaries,
  built by CI and cosign-signed, published to GHCR. `chalkctl` verifies the
  signature before it pulls.
- **Self-installing deployment.** `chalkctl init` renders podman Quadlet units
  and brings up chalkd, Postgres and coturn on a fresh host.
- **Voice and video complete** through screen/game sharing and adaptive
  quality (see below).

---

## Before v0.1.0 — the untagged build (phases 00–30)

The condensed story. The full slice-by-slice record is in
[docs/phase-log.md](docs/phase-log.md).

- **End-to-end encryption (phases 22–25).** Your identity keys come from a
  24-word phrase; each channel has a shared key that encrypts its messages,
  and that key is handed to each member wrapped under their public key. The
  server went back to being a blind relay. Includes picture-word verification
  against key substitution, and key rotation when someone is removed —
  they can't read anything sent afterwards.
- **Voice and video (phase 30).** Discord-style voice channels: a WebRTC mesh
  with coturn as the mandatory relay, signalling encrypted under the channel
  key, and each peer's call fingerprint signed by their identity (a mismatch
  aborts the call rather than continuing unverified). Sidebar occupancy with
  mute/camera/screen badges, a big-tile + filmstrip stage, call duration, and
  a diagnostics drawer. Screen and game sharing with a motion / detail / text
  quality preference, shared program audio, and camera plus screen at the
  same time. Adaptive quality measures your uplink before the call, keeps
  watching passively during it, and divides the budget across peers instead
  of overshooting. Off unless `CHALK_VOICE_ENABLED` is set.
- **Attachments.** Encrypted uploads with encrypted previews and metadata (the
  server sees only sizes), drag-and-drop and clipboard paste with per-file
  progress, and a local ciphertext cache. Giphy is opt-in per user and proxied
  through the server against a host allowlist.
- **Governance.** Each channel is `dictator` or `democratic`. In democratic
  mode, removing or adding a member, deleting a message, or changing the mode
  runs as a proposal the members vote on, with a frozen eligibility snapshot,
  quorum, cooldowns and expiry.
- **Multi-device.** A second device re-enters your encryption phrase, derives
  the same identity and checks it against the published one before saving it,
  so you can't accidentally fork your identity. Your messages echo to your
  other devices.
- **Admin moderation.** Block, unblock, soft-delete and purge users, plus an
  email blacklist, from an in-app admin panel.
- **License: GPL-3.0-or-later → BSD-3-Clause.** chalk moved to GPL only to
  match the `@wireapp/core-crypto` dependency; that dependency and all
  MLS/WASM code were removed in the 21-series rewrite, so the project returned
  to a permissive license. Done by the sole copyright holder; pre-relicense
  commits remain under their original terms (MIT through 9.x, GPL-3.0 during
  11a–21).

---

## Planned

- A server-side mixer (SFU) for voice rooms too large for a mesh.
- Governing per-channel settings by vote (`set_config` proposals).

---

## Phase numbering note

Phase numbers in the commit log and [docs/phase-log.md](docs/phase-log.md)
differ from the original bootstrap scaffold's stub names (the scaffold itself is
gone; [docs/phases/PHASE-00-29-FOUNDATION.md](docs/phases/PHASE-00-29-FOUNDATION.md)
decodes it). The canonical
mapping: **09** auth (shipped as 09a–09d); **10** skipped (the original "MLS"
phase folded into the 11-series); **11a** CoreCrypto foundation and **11b** MLS
DMs (both later removed in the 21-series rip-out); **21** MLS removal; **22–25**
the encryption rebuild that replaced it; **30** voice/video; **31** password +
TOTP auth; **32–38** the client polish arc (mobile, unread tracking, presence,
deletion, branding, edits and reactions).
