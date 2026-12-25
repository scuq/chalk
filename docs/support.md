# chalk support

chalk is a self-hosted, end-to-end encrypted group chat with voice and video calls.
You use it through a server.
The server is yours, or the server of a person who invited you.
The iOS app and the web client both connect to that server.

## Get help

- For a problem with the app or with chalk itself, open an issue at <https://github.com/scuq/chalk/issues>.
  Say which version you use and what you did.
  Do not post your password, your phrases, or a private message.
- For a problem with your account on a server, ask the operator of that server.
  The operator can see the server and its logs, and the developer cannot.
- For a question about your data, read the [privacy policy](privacy.md).

## Connect to a server

1. Open the app.
2. On the first screen, type the address of the server.
3. Sign in with your user name and your password.
4. Type the code of your authenticator app, if the server asks for it.

The app accepts only https addresses.
Passkeys do not work in the app.
Sign in with your password instead.

## Recover your account

chalk has two separate 24-word phrases.

- The recovery phrase resets your password.
  On the sign-in screen, select **lost password, authenticator, or passkey?**.
  Type the recovery phrase and a current code from your authenticator app, and then set a new password.
  The recovery phrase alone does not sign you in.
- The encryption phrase is the root of your encryption identity.
  It never leaves your device.
  A new device needs it to read your old messages.
  If you lose it, you lose access to those messages.

## Delete your account

1. Select **Profile**.
2. Select **security**.
3. Select **delete account**.
4. Type your user name, and then select **Continue**.
5. Type your password and your two-factor code, and then confirm.

A server that runs for app review asks for the password only.

The deletion cannot be undone.
It deletes your direct messages for both people.
Your messages in other channels stay, without your name.
A channel that you own passes to another member.
The [privacy policy](privacy.md) lists all effects.
