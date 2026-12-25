# Konnach

Arabic-first Expo application for inventory, invoices, cash and credit records.

## Local checks

```sh
npx expo lint
npx tsc --noEmit
```

## Android releases

The production EAS profile builds an APK on the production update channel.

```sh
npx eas-cli@latest build --profile production --platform android
npx eas-cli@latest update --channel production --message "Describe the update"
```

The installed app must contain the Expo Updates native module to receive OTA updates. Existing builds without it need one compatible APK update first. OTA releases deliver JavaScript and assets. Native changes require a new build and an appropriate runtime version. The runtime version follows the app version in `app.json`.

Before updating a client device, create and verify a backup in the app. Android can preserve app data during an in-place update when the application ID and signing identity match and the new version is accepted as an upgrade. Do not uninstall the existing app to make an incompatible APK install. Verify the upgrade on a test device before distributing it.

## Product labels and backups

The product form can generate an internal Code 39 barcode and print a label with the product name and sale price. Printer settings can select a separate Bluetooth label printer. Without one, the invoice printer is used.

New backups include local product and category image contents. Remote image URLs remain URLs. Older backups contain only image paths, so they cannot recover missing local photos on another device. Backups contain business records and should be shared only with the intended recipient.
