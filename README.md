# Character Folders

Character Folders adds a browser-side view to the Characters panel in SillyTavern and TauriTavern. It uses the apps’ built-in UI extension loader and requires no additional dependencies.

## Install

In SillyTavern or TauriTavern, open **Extensions → Install Extension** and enter `https://github.com/shadow-8053/shadow-one`.

### Manual installation

Extract the ZIP so `manifest.json` sits directly inside `tavern-character-folders`. Copy the entire folder to one of these locations.

| App | Extension folder |
| --- | --- |
| SillyTavern | `SillyTavern/data/<user-handle>/extensions/tavern-character-folders/` (`default-user` for a single-user install) |
| TauriTavern | `<TauriTavern data root>/default-user/extensions/tavern-character-folders/` |

On TauriTavern desktop, check **TauriTavern Settings → System → Data Directory** for the active data root. Use that folder itself as the root. Refresh SillyTavern or restart TauriTavern, then open **Characters** and look for the **View** selector. The extension also appears in **Extensions → Manage Extensions**.

## Use

- **Custom folders** opens on first use. Choose **New folder**, then go to **All cards**, select one or more cards, choose a destination, and press **Move**. A card belongs to one custom folder. Move it to **Unfiled** to remove the assignment.
- **Tags as folders** shows the tags assigned in the app. Cards with several tags appear in each matching folder. **Untagged** collects cards without assigned tags.
- Search by character name or assigned tag, toggle **Favorites only**, or sort by **Name (A–Z)**, **Name (Z–A)**, **Newest**, or **Oldest**. Date sorting uses the card’s creation date and falls back to the date it was added. Cards without usable dates appear last in both date orders.
- **Default list** opens the built-in character and group browser, including its original filters and bulk tools.

Custom folders and sorting preferences are saved in the app profile. Folders are virtual. Deleting a folder returns its cards to **Unfiled** and keeps the original character files, tags, and chats intact.

[SillyTavern UI extension guide](https://docs.sillytavern.app/for-contributors/writing-extensions/) · [TauriTavern extension guide](https://github.com/Darkatse/TauriTavern/blob/main/ExtensionDEV.md)
