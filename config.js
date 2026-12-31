// Shop settings. This is the only code file you should need to edit.
const SHOP = {
  name: "JANKOFAMILY",

  // The long ID in your Google Sheet link, between /d/ and /edit
  sheetId: "18I9ziUVPKT5g3JJK_lrBEnhtLhvJxhIjSH4-2s6DlCA",

  // One line for each tab in the sheet.
  // name: what customers see on the button.
  // gid: open the tab in Google Sheets. Use the number after gid= in the web address, or paste the whole address.
  tabs: [
    { name: "English", gid: "0" },
    { name: "Japanese", gid: "753397677" },
    { name: "Chinese", gid: "109628634" },
  ],

  // The most of the same card a customer can add to one order. 0 means no limit.
  limitPerOrder: 2,

  // Delivery choices in the cart. Price is in SGD, and 0 shows as Free.
  // The send and copy buttons appear once the customer picks one.
  delivery: [
    { name: "Self Collection", price: 0, note: "Arrange with @Driftyeon" },
    { name: "Tracked Mail", price: 3.40, note: "Singapore only" },
  ],

  // Your logo file, for example "images/logo.png". Empty shows the shop name.
  logo: "",

  // Where the "Send order on Telegram" button goes. Empty hides the button.
  // A group invite link opens the group, and the customer pastes the order.
  // A username link such as "https://t.me/yourname" opens a private chat with the order typed in.
  telegram: "https://t.me/Driftyeon",
};
