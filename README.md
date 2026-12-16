# SEFTCG

The SEFTCG website: cards for sale, buyback rates, and a back office for keeping the inventory up to date.

It is a plain static site (HTML, CSS and JavaScript, no build step), hosted free on GitHub Pages. The styling follows the ConnectSphere (SPM) app: a dark base, glassy header, pill buttons and Space Grotesk headings, recoloured for the deep sea with a scroll-driven bubble hero.

## Pages

| Page | What it is |
| --- | --- |
| `index.html` | Home: bubble hero, newest listings, how buying and selling work |
| `shop.html` | Every listing, with search, filters and a ready-to-send enquiry message |
| `buyback.html` | Buyback rates, the buyback list, and a quote request |
| `consign.html` | Consignment: how it works, terms, and an intake form for owners who want SEFTCG to sell their slabs |
| `admin.html` | The back office for updating inventory, buyback and contact details |

## Updating the inventory

Open `admin.html` on the live site (there's a **Manage inventory** link in the footer).

1. **Connect once.** Make a GitHub fine-grained token: Settings → Developer settings → Fine-grained tokens → Generate new token. Give it access to **only this repo**, with **Contents: Read and write**. Paste it into the back office and tick *Remember on this device*.
2. **Edit.** Add a card (snap a photo straight from your phone), change prices, quantities and statuses right in the list, or tick several cards and mark them sold in one go. Setting quantity to 0 marks a card sold.
3. **Publish.** Everything you change is a draft until you press **Publish**, which saves it all to GitHub as one commit. The live site updates about a minute later.

Photos are shrunk to 1200px and saved in `images/cards/`, so pages stay quick.

### Spreadsheets

**Export CSV** gives you the whole inventory as a spreadsheet. **Import CSV** adds new rows and updates rows whose `id` matches an existing listing. Only `name` is required; the columns are:

`id, name, set, number, language, category, condition, grade, price, qty, status, featured, image, notes, added`

- `category`: `Single`, `Graded` or `Sealed`
- `condition`: `NM`, `LP`, `MP`, `HP` or `DMG`
- `status`: `available`, `reserved` or `sold`
- `price`: in SGD; leave blank to show "Ask"

### Without a token

Choose **Work offline instead**. You can edit the same way, and **Download files** saves the changed `.json` files (and any new photos). Upload them to `data/` (and `images/cards/`) on GitHub.

## Data files

All content lives in `data/`, and can also be edited directly on GitHub:

- `inventory.json`: the listings
- `buyback.json`: intro, rates, the buyback list (`wanted`), steps and terms
- `site.json`: contact handles (WhatsApp, Telegram, Instagram, Carousell, email), location and the repo the back office saves to

The listings and buyback figures that ship with the site are **samples**. Replace them before going live.

## Running it locally

Any static file server works:

```sh
python3 -m http.server 8000
```

then open <http://localhost:8000>.

## Carousell listings

The inventory was imported from the [@seftcg Carousell profile](https://www.carousell.sg/u/seftcg/). Imported cards have ids starting `cs-`, keep a `url` back to their Carousell listing, and show the photo straight from Carousell (`image` is the full photo, `thumb` the small one). Carousell has no public feed. Stock now lives in the Inventory tab of the Google Sheet (see below), and a weekly job keeps it in step with Carousell.

## Buyback requests

The quote form on the Buyback page asks sellers for their Telegram or Instagram username, what they're selling, a list of cards, photos of the cards and their grading certificates, and how they'd like to be paid. Photos are shrunk in the browser before sending.

Requests are **not** stored on this website. They go to a Google Apps Script running in your own Google account (`google/buyback-inbox.gs`), which:

- adds a row to a private Google Sheet, with a **Done** tick box (ticked rows turn grey), an **Open chat** link to the seller's Telegram or Instagram, and a link to their photos
- saves the photos to a private Google Drive folder, **SEFTCG buyback photos**, one subfolder per request
- emails you when a request arrives

The website can only send requests in; it can't read them back. Only your Google account can open the Sheet and the photos.

### Setting it up (once)

1. Create a new Google Sheet (sheets.new) and name it, e.g. *SEFTCG Buyback*.
2. **Extensions → Apps Script.** Delete what's there, paste in all of `google/buyback-inbox.gs`, and save.
3. Choose **setup** in the function menu and press **Run**. Allow the permissions Google asks for (Sheets, Drive, email). If Google says the app isn't verified, choose *Advanced → Go to … (unsafe)*: it's your own script.
4. **Deploy → New deployment → Web app.** Set *Execute as* to **Me** and *Who has access* to **Anyone**, then **Deploy** and copy the Web app URL.
5. In the back office, open **Contact & settings**, paste the URL into **Quote form address**, and press **Publish**.

Until a URL is set, the Buyback page hides the form and shows the chat buttons instead.

If you later edit the script, use **Deploy → Manage deployments → Edit → New version** so the URL stays the same.

## Consignment requests

The form on the Consign page asks for a Telegram or Instagram username, one row per card (name and grade, cert number, the lowest amount the owner wants to receive before commission, and a suggested sticker price), photos of the slabs and their certificates, and a tick to confirm ownership and the 3-8% commission.

It uses the **same Google Apps Script and the same Web app URL** as the buyback form (`buybackEndpoint`), tagged `kind: "consignment"`. Requests go to a separate **Consignments** tab in the same Sheet (Done tick box, Open chat link, card list, totals for what you pay out and the suggested sticker prices, photos link, reference starting with `C`), photos go to the same Drive folder in subfolders ending in `(consign)`, and you get an email titled "New consignment request".

After updating `google/buyback-inbox.gs`, paste the new script in, run **setup** once (it creates the Consignments tab), then **Deploy → Manage deployments → Edit → New version**. The URL stays the same. Until then the form still sends, but an old script files it on the Requests tab as a buyback.

Owners drop cards off at your collection point, which you share with them once terms are agreed (it isn't on the site). The commission range and payout wording are plain text in `consign.html`; edit them there if your terms change.

## Stock list in Google Sheets

The shop reads its stock from the **Inventory** tab of the same Google Sheet that receives buyback and consignment requests. Edit a row (price, status, featured, notes) and the shop updates within about a minute. `status` is `available`, `reserved` or `sold` (a drop-down). If the Sheet can't be reached, or is empty, the site falls back to `data/inventory.json`, so the shop is never blank.

The Sheet is read through the same Apps Script web app (`buybackEndpoint`), by adding `?inventory=1`. Only the Inventory tab is exposed, as JSON. Nothing else in the Sheet can be read from the website.

### Weekly Carousell sync

Carousell blocks requests from Google's servers (it answers 403), so the Apps Script cannot read Carousell itself. Instead, a scheduled job reads your Carousell profile in a normal browser every **Sunday at 11:59 pm Singapore time** and sends the result to the script (`kind: "inventory-sync"`, protected by a secret token made by `createSyncToken`). It only ever does two things: marks a card **sold** when its Carousell listing shows as sold or has been removed, and adds new Carousell listings as **available**. Prices, featured, reserved and notes are never touched. You get an email summary whenever something changes.

That job needs your computer on and Chrome open with the Claude extension at that time. If it misses a week, nothing breaks: the Sheet just keeps its last state, and you can mark cards sold by hand in the Inventory tab.

One-time setup after pasting the script: run `setup`, then `seedInventory` (copies the current stock into the tab), then `createSyncToken`, then redeploy as a new version.
