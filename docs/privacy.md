# Privacy policy for chalk

Last changed: 2026-12-25.

This policy covers the chalk iOS app and the chalk web client.
chalk is group chat software that each operator runs on their own server.
This page tells you who holds your data, what a server stores, and who else receives data.

## Who is responsible

chalk is self-hosted.
You do not sign up with the developer of chalk.
You sign up on one chalk server, and the operator of that server holds your data.

- On a server that the developer runs, the developer is the operator.
- On a server that someone else runs, that person is the operator.
  This policy does not bind that operator, and the developer cannot see that server.
  Ask that operator for their own policy.

The iOS app is a shell around the web page of one server.
It sends data only to the server that you choose, and to Apple for push notifications (see "What leaves the server").
The app has no advertising, no analytics, and no tracking.
The developer does not sell data and does not share it for advertising.

## What a server stores

A chalk server stores these items about you:

- Your user name, your display name, and your email address.
  The server uses the email address for invitation mail and for the mail that confirms an email change.
- A hash of a proof that your browser derives from your password.
  The server never gets your password.
- Your two-factor secret, encrypted with a key of the server.
- Your sessions, each with the time, the IP address, and the user agent of the device that signed in.
- Your public identity keys and the wrapped keys of your channels.
  Your private keys stay on your device.
- Your push registrations, if you turn push on: the device token of Apple, or the subscription of your browser.
- Your channels, your memberships, your friends, and the time of each message.

A server also stores your messages, edits, reactions, attachments, and profile pictures.
Your device encrypts them before it sends them, with keys that the server does not have.
The server stores ciphertext and cannot read the content.
The server can see metadata, such as who is a member of a channel and when messages arrive.
For each message, the server can read the sender, the channel, and the time.
It cannot read the content.
The names of channels are not encrypted, so the server can read them.
The file [threat-model.md](threat-model.md) lists what the server can see, and what it cannot.

## Reports

You can report a message to the operator of the server.
The operator is the person or the organization that runs the server (see "Who is responsible").

A report holds these items:

- The channel, the message, and the time of the message.
- Your account, as the reporter. The operator sees who reported.
- The reason that you chose: spam, harassment, illegal, or other.
- Your note, if you write one.
- The text of the message, only if you choose to share it. A report never holds an attachment.

The server cannot read a message, so a report holds the text only if you share it.
You decide this for each report.
If you share the text, the server stores it as plain text, as you gave it.
The server cannot check that the text matches the message.

The operator of the server can read a report.
The developer of chalk can read it only on a server that the developer runs.
The server finds the sender of the message, and you cannot name another user in a report.

A report stays after you delete your account, or after the sender deletes theirs.
The server deletes the account names from the report then.
The text that you shared stays in the report.
The server does not delete a resolved report at a set time.

## What leaves the server

A server sends data to a third party only in these cases:

- Apple Push Notification service.
  This applies if the operator turned push on and you turned push on in the app.
  Apple gets the device token of your phone and an encrypted payload.
  Apple cannot read the payload.
  A key on your phone decrypts it, and the notification then has the real text.
- The TURN relay of the operator.
  A voice or video call uses this relay.
  The relay sees the IP addresses of the people in the call.
  The media inside the call is encrypted.
- Link previews.
  This applies if you turn link previews on.
  When you paste a link to an allowed site, the server loads that page.
  The server learns the address of the page and your user, and it does not learn the channel or the recipients.
  The preview travels inside your encrypted message.
- GIF search.
  This applies if the operator turned it on.
  The server sends your search words to the GIF service.
  The GIF service sees the IP address of the server and not yours.
- Email.
  The server sends invitation mail and email-change mail through the mail server of the operator.

## What the app stores on your phone

The app stores the list of servers that you entered and its settings on the phone.
The app also stores a key for push decryption in the keychain of the phone.
The web page keeps your session cookie, your keys, and a cache of decrypted data on the phone.
If you delete the app, the phone deletes this data.

## How long data stays

Data stays until you delete it, or until the operator deletes it.
A session ends 30 days after its last use, or one year after sign-in.

You can delete your account in the app.
Select **Profile**, then **security**, then **delete account**.
Type your user name, and then confirm with your password and a two-factor code.
A review server that the developer runs for Apple needs the password only.

The deletion has these effects:

- The server deletes your account. It also deletes the data that belongs to it: your sessions, your public identity keys, your friend links, and your push registrations.
- The server deletes your wrapped channel keys.
- The server deletes your direct messages, for you and for the other person.
- Your messages in other channels stay in the history of the other members.
  They no longer carry your name.
- A channel that you own passes to another member.
  If no other member remains, the server deletes the channel.
- Your email address is not blocked, so you can sign up again.

The server does not delete these items at once:

- Log lines can hold your IP address.
  A server writes a security log line for each sign-in and for each rate limit, and the web server writes an access log.
  The journal setting of the operator sets how long these lines stay.
- A backup that the operator made before your deletion still holds your data.
  It stays until the operator deletes the backup.

The operator of the server can also delete your account.

## Your choices

- You can turn off push, link previews, and GIF search in the settings of the app.
- You can leave a channel and delete a friend.
- You can delete your account, as the section above says.
- To see or export data that a server holds about you, ask the operator of that server.

## Children

chalk is not made for children.
Do not use it if you are under 13 years old.

## Changes to this policy

A change to this policy appears in this file, with a new date at the top.
The history of the file is in the repository.

## Contact

- For the app and for this policy, open an issue at <https://github.com/scuq/chalk/issues>.
- For a server that you do not run, ask the operator of that server.
- Do not post a secret or a private message in a public issue.
