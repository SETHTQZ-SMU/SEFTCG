# SEFTCG

The SEFTCG website: cards for sale, buyback rates, and a back office for keeping the inventory up to date.

It is a plain static site (HTML, CSS and JavaScript, no build step), hosted free on GitHub Pages. The styling follows the ConnectSphere (SPM) app: a dark base, glassy header, pill buttons and Space Grotesk headings, recoloured for the deep sea with a scroll-driven bubble hero.

## Pages

| Page | What it is |
| --- | --- |
| `index.html` | Home: bubble hero, newest listings, how buying and selling work |
| `shop.html` | Every listing, with search, filters and a ready-to-send enquiry message |
| `buyback.html` | Buyback rates, the "currently buying" list, and a quote request |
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
- `buyback.json`: intro, rates, the wanted list, steps and terms
- `site.json`: contact handles (WhatsApp, Telegram, Instagram, Carousell, email), location and the repo the back office saves to

The listings and buyback figures that ship with the site are **samples**. Replace them before going live.

## Running it locally

Any static file server works:

```sh
python3 -m http.server 8000
```

then open <http://localhost:8000>.

## Carousell listings

The inventory was imported from the [@seftcg Carousell profile](https://www.carousell.sg/u/seftcg/). Imported cards have ids starting `cs-`, keep a `url` back to their Carousell listing, and show the photo straight from Carousell (`image` is the full photo, `thumb` the small one). Carousell has no public feed, so the site does not update itself: change a card's status in the back office, or re-run the import.
