# JANKOFamily card shop

A one-page shop that reads its stock from your Google Sheet.

## Your sheet

The sheet has one tab for each language: ENGLISH, JAPANESE and CHINESE. Every tab uses the same columns.

| Column | Needed | What goes in it |
|---|---|---|
| ITEM | Yes | Card name |
| SET | Yes | Fills the Set drop-down. Sets show in the order they first appear. |
| CARD RARITY | Yes | Fills the Card rarity drop-down |
| CARD NUMBER | Yes | For example 4/102. Format the column as **Plain text** first, or Sheets turns 4/10 into a date. |
| STOCK COUNT | Yes | How many you have. 0 or blank hides the card. |
| PRICING | Yes | Price in SGD. Blank hides the card. |
| IMAGE | Optional | The picture's link as text, or a file name from the `images` folder. See Card photos below. |

- New sets and rarities appear in the drop-downs by themselves.
- Spell each set and rarity the same way every time, or it shows twice.
- To add another language, add a tab to the sheet and a line under `tabs` in `config.js`.
- Keep sharing on "Anyone with the link: Viewer".
- Anyone can find the sheet through the website. Keep cost prices and customer details in a different sheet.
- The site does not change the sheet. Lower STOCK COUNT yourself when a card sells.

## Card photos

Paste the picture's **link as text** in the IMAGE column. Do not insert or paste the picture itself, and do not use `=IMAGE()`. Google sends the website a blank for both.

These work:
- A direct picture link, usually ending in .jpg, .png or .webp
- A Google Drive share link, with General access set to "Anyone with the link"
- A Dropbox share link, or an Imgur link to a single picture
- A file name from the `images` folder, such as `mew-r.jpg`

A link to a web page that has a picture on it does not work. If a photo cannot load, the card shows "No photo yet".

## Put it online

1. Create a public repository on GitHub.
2. Choose Add file, then Upload files. Drag in everything in this folder, including the `images` folder.
3. Go to Settings, then Pages. Under Branch choose `main` and `/ (root)`, then Save.
4. GitHub shows your web address on that page after a minute or two.

## Settings

Edit `config.js` to add your logo, change the Telegram link, or to use another sheet.
