# Club photos

How the club photos in PlusFore were found, first run for Scotland on 10 November 2026.

## Rules

- Golf course or clubhouse photos only. No car parks, roads, signs, snow, people close up, or views where the course isn't the subject.
- Nothing closed or out of date: no former, disused or boarded up clubhouses, and no photos of a course that has since closed or been renamed. Check the title as well as the picture (Machrihanish's "Old Clubhouse" is a pub).
- Openly licensed photos only, from Wikimedia Commons (most are from Geograph Britain and Ireland, CC BY-SA 2.0). Each must be shown with its credit, which the app does under the photo.
- Every photo is looked at before it's used. A placeholder is better than a poor photo.
- A club's own photos, sent with permission, should replace these over time.

## Steps

1. `candidates.py clubs.json > candidates.json`: for each club (id, name, lat, lng), photos on Commons within 800 m whose title or description says golf course or clubhouse, with car parks and the like filtered out. Up to 8 per club, the ones naming the club first.
2. Download each club's top 6 thumbnails at 330 px (a standard Wikimedia size; others are refused). Wikimedia rate limits heavy downloads, so the Scotland run fetched them through Apify in four slow runs.
3. `sheets2.py candidates.json thumbs.json outdir`: contact sheets, five clubs per sheet, candidates numbered.
4. Claude agents look at each sheet and choose one photo per club, or none, by the rules above. The choices are then checked, borderline ones removed, and any photo picked for two clubs kept only for the club it names.
5. `build_photos.py candidates.json choices.json > photos.json`: rows for the `clubs` table (`photo_url` at 960 px, `photo_credit`, `photo_page`, `photo_licence`, `photo_source`).

## Scotland, first run

515 clubs; 281 had candidates; 208 got a photo after review.

## Scotland, second pass

`candidates2.py clubs.json skip.json > candidates.json` searches 1.5 km instead of 800 m, takes up to 100 photos, and skips any photo already judged for the club or used for another club (`skip.json`: `{"used": [...], "seen": {club_id: [...]}}`). A pick is only kept if its description names the club or it was taken within 800 m, so a neighbouring club's course isn't used by mistake.

307 clubs without a photo; 148 had new candidates; 89 got a photo after review. Scotland total: 297 of 515 clubs.

## Third pass, 17 November 2026

`candidates3.py clubs.json skip.json candidates.jsonl [batch size]` does the same search as the second pass but saves each club's result as it finishes, so a run that stops can carry on from where it left off. 157 of 243 clubs without a photo were searched before the run reached its time limit; 118 had candidates.

Each pick was then checked against its title as well as the picture. Eleven were taken out because the title showed a different place: a bowling green, Wick in Gloucestershire, a former course, or a neighbouring club's course (Pitreavie for Dunfermline, Kinmylies for Inverness, Leven Links for Scoonie, the Keir course for Killermont, and so on). 84 clubs got a photo. `updated_at` was moved on for those clubs so phones download the new list.

The other 86 clubs were then searched: 57 had candidates. 28 got a photo. The rest had only roads, car parks, snow, scorecards, a neighbouring club's course (Routenburn for Largs, Prestwick for St Cuthbert, Langlands for East Kilbride) or something else entirely (a campsite, a pony club, aerial photos of Florida). Four courses that are no longer listed in the app (Balgove, Strathtyrum, Jubilee, Lynedoch) were left alone.

All 243 clubs without a photo have now been searched once with the 1.5 km search; 112 got a photo across this pass.

## Northern Ireland, 18 November 2026

All 94 Northern Ireland clubs were searched with `candidates3.py`; 52 had candidates and 32 got a photo, including Royal Portrush, Royal County Down, Royal Belfast, Portstewart's Old Course and Lough Erne.

Picks were also checked against where the photo was taken, using the coordinates on Commons. That ruled out two namesakes in England (Greenmount, 279 km away, and the Manor House, 479 km away). Titles ruled out others: courses in Wales, Scotland, Swindon, Berkshire and Leeds turned up for Bangor, Balmoral, Knock and Temple, Royal County Down for Down Royal, Downpatrick's bar for St Patrick's, and a bowling green for Carrickfergus. The rest had only car parks, roads, signs or farmland.

## Wales, 22 November 2026

All 158 Welsh clubs were searched with `candidates3.py`, in two runs. 121 had candidates and 93 got a photo after every thumbnail was looked at, including Royal Porthcawl, Royal St David's, Conwy, Celtic Manor's Twenty Ten clubhouse, Southerndown, Pennard, Tenby, Nefyn and Aberdyfi.

Titles ruled out a course in Scotland for Clays (Cluny Clays), the Silver Birch course for Abergele, Parc Garnant's clubhouse for Brecon, Caerleon's rugby club, Puerto Rico and Sussex courses for Beach Golf Course, and a cake for both Fore clubs. Photos that showed a squirrel, a ruined mill, a digger, a minigolf course, a street sweeper or a road sign were left out, as were two old black and white views of Llandrindod Wells. Coordinates on Commons confirmed the doubtful picks for Abergele, Merthyr Tydfil and Langland Bay. Earlswood was added later, once Geograph placed one of its photos in Neath Port Talbot; its other photo turned out to be Earlswood in Surrey. Castell Coch, Castell Heights and the clubs Cowork marked as unsure got no photo.

In the second run, titles ruled out Tydd St Giles in Cambridgeshire for St Giles, Pitreavie in Fife and birch trees for Silver Birch, Wiltshire courses for Ridgeway, fields and woodland for the Rolls of Monmouth, and a park pitch and putt for Pontypridd. Geograph placed The Grove's only course photo at Chandler's Cross in Hertfordshire, so it was left out. Geograph also confirmed that the photos chosen for Whitehall, Ridgeway, Tredegar Park, Wrexham, Rhuddlan, Radyr, Rhyl and Tenby were taken in the right part of Wales.

## England, from 28 November 2026

1,867 English clubs without a photo are being searched with `candidates4.py`, which does the same search as `candidates3.py` but waits and retries when Wikimedia rate limits it, so it can run for hours alongside the downloads. The search and downloads are slow (about 70 clubs an hour), so clubs are reviewed in batches as their thumbnails arrive:

1. `mkwork.py candidates.jsonl workN [earlier cands.json ...]`: clubs with candidates not in an earlier batch, their top 6, and the thumbnail list for `fetch.sh`.
2. `mkpart.py workN partM [done.json]`: the clubs whose thumbnails have all downloaded, as `cands.json` and `thumbs.json`.
3. `sheets2.py` and `titles.py partM`: contact sheets, and each sheet's titles, distances and whether the club is named.
4. Agents follow `REVIEW-RULES.md` (the rules above, plus: a pick must name the club or be within 800 m, and a photo with no location is only used if its title names the club and there's no well-known namesake).
5. Doubtful picks are checked again, then `build_photos.py` and `mksql.py` write the update, which only fills clubs that are active and have no photo.

By 29 November, 845 clubs had been reviewed and 625 got a photo, including Sunningdale, The Berkshire, Swinley Forest, Royal Lytham, Royal Liverpool, Ganton, Hartlepool and Royal Ashdown Forest. Titles ruled out neighbours and namesakes: Tyrrells Wood for The Leatherhead Club, Pitcheroak for Redditch, Tapton for Chesterfield, Effingham Park for Effingham, Hillside for Southport and Ainsdale, Formby for Formby Ladies, Bracken Ghyll for Ghyll, Broome Manor for Swindon (Staffordshire), Werneth Low for Werneth, Cotswold Hills for Ullenwood Manor, courses in Oregon, Switzerland and New York, an Augusta postcard for Boston, and a football ground for Walsall. Robin Hood, Hoylake, Horton Park and Wirral Ladies got no photo because the titles could belong to another club. Seven picks were for clubs already hidden as closed, so they were skipped.

Wollaton Park was listed twice (`osm-w29402952` and `osm-w30546612`, same website); the duplicate has since been hidden.

All 1,867 English clubs had been searched by 29 November. 1,290 had candidates, and every one was reviewed with the stricter quality rule in `REVIEW-RULES.md` (the highest quality photo that meets the rules, ideally a green with the flag in, and none when in doubt). The last batch of 56 gave 45 photos; Lydd, Leek, Tenterden, Himley Hall, Stafford Castle, Melton Mowbray, Brocton Hall, Oxfordshire and Horton got none because their candidates were car parks, roads, footpaths or namesakes, and Dewlands Manor's photos were titled as a former course. England now has a photo for 960 of its 1,834 listed clubs, and 15 earlier picks were swapped for better photos.

## Ireland, 29 November 2026

The 351 clubs in Ireland and Northern Ireland still without a photo were searched with `candidates4.py`. Only 93 had candidates, because Geograph covers far less of Ireland, and 30 got a photo, including Ballybunion, Lahinch, Waterville, Royal Dublin, Portmarnock, Old Head, Adare Manor, Fota Island, County Sligo and Druids Glen. Titles ruled out Bandon Dunes in Oregon for Bandon, Sutton Hall in England for Sutton, Old Head for Kinsale, Killeen Castle for Killeen, Royal Lytham for St Anne's and a course in Hay-on-Wye for Summerhill. A murky Wicklow Head photo and a windmill at Kirkistown Castle were left out as doubtful. Ireland now has a photo for 62 of its 383 listed clubs.

## Scotland and Wales third pass, 29 November 2026

The 183 Scottish and Welsh clubs still without a photo were searched again with `candidates4.py`, skipping every photo already judged. 75 had new candidates and 15 got a photo under the stricter quality rule, including Wick, Taynuilt, Rothes, Kinloss, Calderbraes, Vale of Leven, the Rolls of Monmouth, the Vale of Llangollen and Greenmeadow. The rest had snow, signs, roads, scorecards, old black and white photos, a squirrel, or a neighbouring club's course (Pitreavie for Dunfermline, Prestwick for St Cuthbert, Old Padeswood for Mold and Padeswood & Buckley, Langlands for East Kilbride, Glasgow Gailes for North Gailes), and Whitemoss's photos were titled as a former course. Lochview in Coatbridge was listed twice, so the duplicate was hidden. Scotland now has a photo for 402 of 513 listed clubs and Wales for 102 of 158.
