# Club data checks

How PlusFore's club list (websites, hole counts, closed clubs) and English opens were filled in and
kept honest. Photos have their own notes in `club-photos/README.md`, and the Scottish and Welsh
opens in `competitions-poc/README.md`. The scripts for rerunning the opens second pass, retries and
hole counts are in `tools/` (see `tools/README.md`).

## Ground rules

- Record only what a club's own page says. Never invent or tidy up a name, date or fee.
- Never fetch booking platforms (BRS, ClubV1, HowDidiDo, IntelligentGolf, dotgolf, Golf Genius) or
  Golf Empire. `competitions-poc/fetch.js` refuses them and obeys robots.txt.
- A club is only hidden (`active = false`) on clear, dated evidence that the course has closed, and
  never while it has an active open listed. Where only a driving range, footgolf, disc golf or pitch
  and putt is left, it counts as closed for golf.
- Every database change sets `updated_at = now()` so phones pick it up.

## Websites (23 November 2026)

Search helpers suggested a site for each club without one (one search per club, directories and
booking platforms ruled out). Every suggestion was then loaded with `fetch.js` and only added if:

1. the page names the club (or the hotel, resort, council or operator that runs it), or
2. the site shows only a "One moment, please..." bot check, but the web address itself is the
   club's name (for example `royallytham.org`).

Left out: casino, betting and game-cheat sites on old club domains, parked or for-sale domains,
suspended hosting, blank hosting pages, unrelated businesses with the same name, and addresses
that don't name the club.

| Where | Added | Websites now |
| --- | --- | --- |
| England | 371 | about 1,465 of 1,849 clubs |
| Republic of Ireland | 80 | about 193 of 298 clubs |

`linkcheck.py` sorts already loaded sites into fine, clearly bad (spam, parked, suspended, empty)
and look by hand. Run on the North West it removed 4 links (Maryport to a betting page, Castle Hawk
for sale, Sutton Hall blank, Liverpool Municipal North to a general council page). Newtownstewart's
link in Northern Ireland was removed for the same reason (now an Indonesian betting site). The
other 882 older English sites were checked in a separate run.

## Hole counts

`holes.py`: a hole count is only taken when a club's homepage names a single number of holes (9,
18, 27 or 36) at least twice and no other number, and only when the site belongs to one course. Each
result is still read by eye: Breightmet was left out because "plays 18 holes" means 9 played twice.
Added: 21 in Wales, 7 in Northern Ireland, 18 in North West England, 18 in the Republic of
Ireland, 18 in Yorkshire and the North East, 9 in the Midlands, 8 in the South West, 7 in South Central, 9 in the East of England, 15 in London
and the South East, 3 more in the Republic of Ireland (Royal Eastbourne left out: its page names only its 9 hole second course).

## Closed clubs

29 English clubs were hidden on dated evidence (news reports, council records, the club's own
notice or a London Gazette liquidation), plus four whose name in the map data already said
"(closed)". The 13 English clubs where sources still disagree are in
`cowork-england-closed-check.md`, a prompt for Cowork.

## English opens

The method used in Wales, region by region:

1. Load every club homepage in the region (`fetch.js --html`), then `competitions-poc/classify.py`
   finds links to the club's own opens pages.
2. Load those pages and keep the ones that show 2027 or other future dates.
3. Readers follow `EXTRACT-opens.md` (put today's date in it first). Titles are the club's own
   wording, a year must be certain, and every other field is filled only if the page states it.
4. `build_opens_insert.py` checks dates, allowed values and dashes, then writes the insert. Before
   running it, drop invitation days that need a member to invite you: they are not opens. Match on
   the title only (notes can mention a "member and guest" price for a real open).
5. Look at any open whose title carries a different year from its date. Clubs often reuse last
   year's title, so check the page's full date before trusting or rejecting it. Matching weekdays
   alone don't prove a year: 2021 and 2027 share a calendar, so an old table relabelled "2027"
   still fits (Tehidy Park's page said its 2027 dates weren't confirmed, so it was left out).
   County championships and "placeholder" entries are not club opens and are dropped too.
6. The insert skips anything already listed for the same club on the same day. Clubs with an open
   week can run two events on one day: check what was skipped and add those by hand. Opens more than about
   500 days ahead are held back for a later run.

North West England: 66 clubs had future opens pages; 372 opens at 58 clubs were added on 23 November
2026 (26 November 2026 to 27 December 2027), after dropping 10 invitation days.

| Region (23 November 2026) | Clubs with future opens pages | Opens added |
| --- | --- | --- |
| North West England | 66 | 372 |
| Yorkshire and the North East | 49 | 262 |
| Midlands | 44 | 239 |
| South West (with Herefordshire, Worcestershire and south Warwickshire) | 34 | 281 |
| South Central (Hampshire, Isle of Wight, Berkshire, Oxfordshire, Buckinghamshire, south Northamptonshire, west Surrey and West Sussex) | 19 | 58 at 15 clubs |
| East of England (Norfolk, Suffolk, Cambridgeshire, Essex, Bedfordshire, north Hertfordshire, south Lincolnshire and Rutland) | 17 | 57 at 11 clubs |
| London and the South East (Greater London, south Hertfordshire, west Essex, Kent, east Surrey and East Sussex) | 45 | 74 at 24 clubs |
| Republic of Ireland | 5 | 2 (Mallow; euro fees go in the notes, never in fee_gbp) |
| Republic of Ireland, second pass (28 November 2026: 37 failed homepages retried and fixtures pages read too) | 23 | 1 (Mullingar) |

In all, 1,343 English opens at 220 clubs, and every English club with a website has now been
through a run. In London and the South East, Finchley's general competitions list (junior and
academy days), Chigwell's Captains Charity Day and all but Nevill's Scratch AM-AM were left out as
members' events; Princes Park's link (now a betting site) was removed.

A fee of £100 or more that the page gives without saying per person or per team goes in the notes
("Entry fee £X (the page does not say whether per person or per team).") instead of `fee_gbp`, so
a team price never reads as a price per player. This started with the East of England run; on 28
November 2026 the same was done to 84 earlier English opens, mostly team events. Individual
championships keep their fee, since one entry is one player.

Most Irish clubs had not published their 2027 opens by late November (60 of them post opens only on
BRS, which is never fetched). Run Ireland again in February, when the season's fixtures go up.

## Closure check, 29 November 2026

The 17 clubs in the two Cowork prompts were checked from web search results (pages could not be
opened from the session). Results are in `closure-check-2026-11-29.csv`. Five were hidden on dated
evidence: Caddington (closed October 2024 for rebuilding; show it again if it reopens), Kent & Surrey
(site sold 2023), TFG Penketh (only the range left, May 2025), Marlay Park (shut since 2018) and
Landscape House (the former Clonlara club). The other 12 stay visible as UNSURE; the Cowork prompts
can still settle them. The duplicate Wollaton Park Golf Course (osm-w29402952) was also hidden in
favour of Wollaton Park Golf Club (osm-w30546612).
On 29 November 2026 the duplicate Isle of Purbeck Golf Course (osm-w810833018, 500 m from the
clubhouse, no holes, website or opens) was hidden in favour of Isle of Purbeck Golf Club
(osm-r3883326, 27 holes), which covers both its courses.
The same day Loch View Golf Course (osm-w24634056, Coatbridge) was hidden as a duplicate of
Lochview Family Golf Centre (osm-n13966627809), 150 m away; its website, the council's
Lochview Family Golf Centre page, was moved onto the entry that keeps the centre's own name.

## Duplicate clubs sweep, 2 December 2026

Active clubs under 1.5 km apart with matching names were compared (29 pairs). Most are separate
clubs and were left alone (Formby and Formby Ladies, Lundin and Lundin Ladies, Portmarnock Golf Club
and Portmarnock Links, Irvine and Irvine Ravenspark, Addington and Addington Palace, Drumoig and the
golf centre beside it, and others). Six were the same club listed twice, none with opens, leads or
games attached, so the extra entry was hidden: Craigielaw Golf Course (osm-r19018950), Mannings Heath
Golf Course (osm-w424340558), Adare Manor Hotel & Golf Resort Ireland (osm-w283343615), Tapton Park
Golf Club (Dobbin Course) (osm-w279112671), Breedon Priory Golf Centre (Main Course) (osm-w195553878)
and Stapleford Abbotts - Priors Golf Course (osm-w4282738), whose photo moved to Stapleford Abbotts
Golf Course. Left for a person to decide: Royal Lytham & St Annes is listed as a Golf Club with 9
holes and a Golf Course with 18 (keep one with the right holes); Stepaside Golf Course and Stepaside
Golf Centre, Thorney Golf Centre and Thorney Lakes, and Allhallows' two entries may each be one place.

Cowork follow-up, 29 November 2026 (England, 10 clubs): hidden on dated evidence were Northolt
(footgolf since 2017; clubhouse approved as a clinic 31 May 2024), Canons Court (closed 2014 per
Golf's Missing Links) and Norton (closed 2016 per Persimmon's September 2025 planning statement).
Ratcliffe on Soar stays visible: Cowork marked it closed, but only because the power station shut
on 30 September 2024, with no dated notice about the course. Still unsure, and each needs a phone
call: Highbullen (The Mole Resort, leans open), Clowance, Essington, Belford, Sawdon Pines and
Wessex Downs.

Cowork follow-up, 29 November 2026 (Ireland, 2 clubs): Dublin City Golf Course (osm-w550922071)
hidden. The club was given notice to leave the Ballinascorney site (boards.ie, 26 February 2018) and
only footgolf (Footee) runs there now. Ballinascorney Golf Club (osm-w61163243) is a separate site
and stays. Cabra Castle stays visible: reviews conflict (closed for maintenance or for good) and
the hotel's number is +353 42 966 7030.

## Irish and Northern Irish club websites, 29 November 2026

The 118 clubs with no website were looked up from search results and each club's own homepage.
84 websites were added (`ireland-websites-2026-11-29.csv`). Three found sites were left out as
doubtful: Citywest (the course may have closed in 2020), Ballyclare (its site shows signs of being
hacked) and Summerhill (a security check stopped the page being read). Hotel courses point to the
hotel's own site. The European Club's site now redirects to brittasbayclub.ie: the club says it
was renamed Brittas Bay Club in 2026 and the course is closed until spring 2027. Its name in the app
is unchanged until the club's own pages confirm the new one.

## London, the South East and the East of England, second pass, 29 November 2026

Homepages that failed were retried, fixtures pages were read, clubs with no opens link were searched
through their own menus and sitemap, and pages with nothing future were fetched again. 39 opens at
9 clubs were added (11 December 2026 to 27 October 2027): Crowborough Beacon 10, North Shore 7,
Royston 7, Walton Heath 6, Kings Hill 4, East Herts 2, and one each at Westerham, The Drift and
Essendon.
Held back: Hunstanton's 7 (the page's "Thursday 25th November 2026" is a Wednesday, so it may be a
relabelled 2021 list; check again in the new year), Cooden Beach's "Ladies Open 2026 (Pairs)" (the
title's year disagrees with its 2027 date) and two Royston scrambles whose pages don't say visitors
can enter. Ifield's page says the club closes in April 2027 for housing: hide it then. Magdalene
Fields (Berwick-upon-Tweed) is filed under London and the South East by mistake and belongs to the
North East run.


## Scottish hole counts, 2 December 2026

The 239 active Scottish clubs with a website and no hole count were checked against their own sites
(robots.txt obeyed, booking platforms never fetched). 70 got a count, each from a present tense
statement on the club's page, listed with its URL and exact phrase in
`scotland-holes-2026-12-02.csv`: 23 by the Welsh method (the count named twice, no other number) and
47 from one clear statement such as "Our scenic 18-hole course". Counts: 9 holes 31, 18 holes 34,
27 holes 2 (Muckhart, Greenock), 36 holes 1 (Trump International, two courses), 13 holes 1 (Port
Bannatyne, which plays 12 then repeats 5). Left out: four whose count came only from history lines
(Thornhill, Colville Park, Port Glasgow, Kilsyth Lennox), clubs with several courses and no stated
total (Fairmont St Andrews, Dullatur, Turnberry, St Andrews Links, Royal Dornoch and others), and
counts seen only in green fees or competition text.
## Irish hole counts, 2 December 2026

The 313 active clubs in the Republic and Northern Ireland with a website and no hole count were
checked the same way as Scotland. 122 got a count from a present tense statement on the club's own
page (listed with URL and phrase in `ireland-holes-2026-12-02.csv`): 18 holes 82, 9 holes 27,
27 holes 9, 36 holes 2 (Carton House, Lough Erne) and Clonakilty at 14 (its page says "Our 14 hole
parkland course"; its 18-hole layout opens next summer, so update it then). Left out: Ballyearl
(count only on a council booking page), Borris (a journalist's quote), history-only mentions (North
West, Rathdowney, Monkstown, Courtown, Rockmount, Connemara), clubs with several courses and no
stated total (Ballybunion, Lahinch, Royal County Down, Portstewart, Rosapenna, Ballyliffin and
others), and pages where the number came from blog titles, captions or competitions.

## North of England second pass, 2 December 2026

The North West, Yorkshire and the North East were run the same way as London and the East, for
clubs with no future opens: failed homepages retried, fixtures pages read, menus and sitemaps
searched, and clubs that only link to a booking platform checked for their own list (booking
platforms never fetched). 423 of 524 club sites tried, 309 read. 272 opens at 42 clubs were added
(3 December 2026 to 26 November 2027), every date checked against its weekday: Windermere 20,
Magdalene Fields 20 (moved here from the London run), Pleasington 15, Fairhaven 14, Cleveland 13,
Manchester 13, Preston 12 (from its 2027 PDF), Eden 11, and 34 more clubs. Held back (listed with
reasons in `second-pass-north-2026-12-02.csv`): weekday mismatches, Hickleton's 7 (look like a 2026
list relabelled), Keswick's ("2027 dates coming soon"), Rothbury's 8 with no year, 2026 dates inside
2027 lists, invitation days, The Open regional qualifying, and Mytton Fold's four Captain's Charity
Evenings (informal club evenings). About 66 sites (Didsbury, Settle, Skipton, Walmersley, Hebden
Bridge, Queensbury and others) couldn't be reached and should be tried again.

## English hole counts, part 1, 2 December 2026

518 active clubs in the North West, North East, Yorkshire, London, the South East and the East of
England (no hole count, with a website) were checked the same way as Scotland and Ireland; 471 sites
read. 179 got a count from a present tense statement on the club's own page
(`england-holes-part1-2026-12-02.csv`): 18 holes 122, 9 holes 38, 27 holes 8, 36 holes 4 (The
Rayleigh Club, Littlestone, Ramside Hall, Bramshaw), and the unusual Backworth and Dunnerholme 10,
Chiddingfold and Fleetlands 12, Werneth Low 11, Brandon 14 and Three Lakes 6. Left out: Mitcham,
Crosland Heath and Scarborough South Cliff (weak wording), several-course clubs with no stated total
(Wentworth, Burhill, Slaley Hall, Frilford Heath, Gog Magog and others), history-only counts (Thirsk,
Runcorn, Lees Hall, Rochdale), Alston Moor ("18 holes over its 10 greens") and Oulton Hall (27 on
its page, 36 on a sister site). Ageas Bowl is 9 until its extension to 18 opens. The East Midlands,
West Midlands and South West follow once their opens pass finishes.

## Midlands and South West second pass, 2 December 2026

The East Midlands, West Midlands and South West were run the same way as the north: 291 clubs with a
website and no future opens, 239 reached. 190 opens at 27 clubs were added (4 December 2026 to
9 December 2027), every weekday checked: Yelverton 19, Launceston 14, Clevedon, Falmouth, Oake
Manor, Stinchcombe Hill and Worksop 11 each, Whittington Heath 10, Carlyon Bay 9, and 18 more clubs.
Naunton Downs' two dates are provisional on its page and say so in their notes. Held back (in
`second-pass-mids-sw-2026-12-02.csv`): a weekday mismatch at Carlyon Bay, Tehidy's unconfirmed
calendar, invitation days, events run by other companies, Falmouth's TBC day, old lists, clubs with
no dates yet, and lists only on booking systems (Matlock, Worcestershire, Thurlestone, Long Ashton).
52 sites couldn't be reached (Burnham & Berrow, East Devon, Weston-super-Mare, Swindon and others).

## English hole counts, part 2, 2 December 2026

228 active clubs in the East Midlands, West Midlands and South West (no hole count, with a website)
were checked with part 1's scripts; 213 sites read. 79 got a count from a present tense statement on
the club's own page (`england-holes-part2-2026-12-02.csv`): 18 holes 53, 9 holes 16, 27 holes 4
(Crane Valley, Woodspring, Hellidon Lakes, Stonebridge), 36 holes 4 (Saunton, The Nottinghamshire,
Whittlebury, St Mellion), Stanedge and Alfreton 10, and Cumberwell Park 54 ("Wiltshire's only 54
hole golf course"). Three council courses (Boldmere, Cocks Moors Woods, Lickey Hills) take their
count from the operator's own pages. Left out: Widney Manor (its site is branded Solihull Golf
Club), several-course clubs with no stated total (Woodhall Spa, St Enodoc, Hawkstone Park and
others), Morley Hayes (three records share one site), history-only counts, Hartland Forest (still
restoring its 18th), weak wording (Kettering, Cotswold Edge) and a journalist's quote (Cavendish).

## North of England retry, 2 December 2026

The 86 northern clubs whose sites failed in the second pass were tried again with a plain
"PlusFore/1.0" user agent (some sites had dropped the earlier one). 20 answered. 15 opens were added:
Skipton 10 (its 2027 table) and Rochdale 5 (its 2027 list; "Spooky Shoot" left out as a social
event). Held back: Skipton's Three Peaks Festival (run across three clubs, booked elsewhere),
Manchester's Autumn Open (its weekday doesn't match the date), clubs with only past 2026 dates
(Queensbury, Hebden Bridge, Barnsley, Kirkby Lonsdale), and Caldy and Royal Birkdale, whose dates
are only on booking platforms. About 66 sites still can't be reached (Didsbury, Settle, Walmersley,
Tynemouth, Hoylake, Warkworth and others): try again another day.

## Scotland and Wales second pass, 3 December 2026

503 active clubs in Scotland and Wales with a website and no future opens were run through the tools
in `data-checks/tools`. 121 opens at 17 clubs were added, every weekday checked: Tain 17,
Kirriemuir 16, Pitreavie 12, Kingussie 12 and 13 more clubs (`second-pass-scot-wales-2026-12-03.csv`).
Held back: Torwoodlee (its page was last updated in November 2024), Covesea (the page date and the
extracted date differ), weekday mismatches, invitation days, a football club's event, county
championships and TBC dates. Arbroath's stale 2026 booking link was left off. About 20 Scottish
clubs still only show 2026 lists, and 65 sites couldn't be reached: try again in the new year.

## England retry, 3 December 2026

681 English clubs in the North West, Yorkshire, North East, East Midlands, West Midlands and South
West with a website and no future opens were run through `data-checks/tools`; 574 homepages
answered. 144 opens at 24 clubs were added, every weekday checked: Bridlington 13, Market Drayton,
Seaham and Seaton Carew 9 each, and 20 more clubs (`england-retry-2026-12-03.csv`). Bridlington's
2027 list sits at an address still saying "opens-2025", but every weekday fits 2027. Middlesbrough's
fees were left off because the prices don't line up with the events. Held back: Melton Mowbray's
Past Captains Competition (entry limited), 2026 lists relabelled 2027 (Heworth, Hickleton, Cotswold
Hills), Knighton Heath's list (word for word Market Drayton's), rows with unclear dates or no names,
invitation and qualifying events, events run by others, and lists only on booking systems (Matlock,
Masham, Nelson, Vicars Cross). 107 homepages still didn't answer (Didsbury, Settle, Walmersley,
Tynemouth, Warkworth and others).

## Provisional dates taken down, 3 December 2026

PlusFore lists confirmed dates only. Five upcoming opens whose date the club hadn't fixed were made
inactive: Corhampton Pro Am (date provisional), Naunton Downs' Gents Seniors Pairs and Seniors Mixed
Pairs (provisional dates), Harleyford's Tyrrell Hatton Junior Masters (date marked TBC) and Duff
House Royal's Herring & White Fish Trades 4 Day (its page gives a weekday that doesn't match the
date). Opens with only a fee, tee times or entry details still to come stay listed. `opens_build.py`
now holds back any open whose title or notes say the date is provisional or TBC, and
`EXTRACT-opens.md` tells extractors to skip them.
The app's national championships list also carried two provisional dates (English Men's Open
Mid-Amateur at Blackmoor and English Men's Amateur at Sherwood Forest, from county unions' draft
fixtures). The app now leaves out any championship marked provisional in `src/data/events.ts`, and
migration 0047 took them out of the reminders table. Add them back once England Golf confirms them.

## Northern Ireland clubs, 3 December 2026

The 94 active Northern Ireland clubs were checked against Golf Ireland's club finder (87 clubs in
the six counties). Six missing clubs were added with ids `gi-<Golf Ireland club id>` and source
`golfireland`, each confirmed by the club's own live website: Bushfoot, Cushendall, Antrim (the
members' club at the council's Allen Park course), City of Derry, Loughgall and Aughnacloy
(`northern-ireland-clubs-2026-12-03.csv`). Locations are from a map link on the club's site or its
postcode's centre point, so a few may sit up to a kilometre off. Hole counts only where the club
says so (Cushendall 9, Antrim 18). Held back: Castle Hume (only a Golf Ireland listing, its domain
is parked and its postcode doesn't exist). Already in the table under another name: Lambeg
(Aberdelghy), Rathmore (Valley Links), Silverwood (Craigavon), Mourne, the RCD ladies' club and
Annesley Links (Royal County Down), Downpatrick (St Patrick's), Gilnahirk (Castlereagh Hills). Not
found: Knockbracken, Newry, Ringdufferin and Benburb Valley (both reported closed), Traad Ponds.
OpenStreetMap's servers couldn't be reached, so OSM wasn't rechecked. "Ballymoney Golf Course"
(osm-w28517535) is the Co. Wexford club and stays under Ireland.

## Welsh clubs, 3 December 2026

Wales Golf's club finder (149 entries) was checked against every row in the clubs table. Ten clubs
were added with ids `wg-...` and source `walesgolf`, each confirmed by its own live website: Bala,
Builth Wells, Creigiau, Old Padeswood, Plassey, Pontypool, Raglan, Swansea Bay, The Vale Resort and
St Mellons (placed at the inactive "St. Mellons Hotel and Country Club" row's position, 0.2 km from
Wales Golf's) (`wales-clubs-2026-12-03.csv`). Locations are Wales Golf's, each within 0.8 km of the
club's postcode. Held back: Knighton (old domain is now a betting site) and Priskilly Forest (site
refused our fetcher), both only on Wales Golf's list. To look at: Llandovery (probably the
"Llandovery College" row), Usk Valley (plays at Celtic Manor), Castell Heights (Wales Golf calls it
inactive), the two Tenby rows, and Llanymynech (an English address, missing from the table).

## Republic of Ireland clubs, 3 December 2026

Golf Ireland's club finder lists 295 clubs in the 26 Republic counties; 224 matched an active row.
26 missing clubs were added with ids `gi-<Golf Ireland club id>` and source `golfireland`
(`republic-clubs-2026-12-03.csv`): 22 confirmed on their own live sites (Achill, Ballybofey &
Stranorlar, Boyle, Callan, Castlemartyr, Castlerosse, Ceann Sibeal, Claremorris, Crover House,
Donegal, Dromoland Castle, Dunfanaghy, Edenderry, Glasson, Greenore, Gweedore, Highfield, Kilkee,
Letterkenny, Seapoint, South Meath, Tipperary) and four whose live sites sit behind a bot check
(Castlerea, Narin & Portnoo, New Forest, Newcastle West, whose listed phone looked a digit short so
was left off). Locations are Golf Ireland's. Held back with no working website: Co. Meath, Cloughaneely,
Maine Valley, Ballaghaderreen, East Cork and Otway (reported closed in 2019).

Adare Manor Hotel & Golf Resort Ireland (osm-w283343615) was made active again: the 2 December
duplicate sweep took it for Adare Manor Golf Club, but that is the separate members' club with its
own course 1.2 km away (Golf Ireland lists both). Left to check: Clonlara (Golf Ireland's pin is on
the inactive Landscape House row), Harbour Point (now at Water Rock, an inactive row), and renamed
clubs Golf Ireland lists under another name (Athlone at Hodson Bay, Belmullet at Carne, Co. Louth at
Baltray and others), which already have rows.

## Scottish clubs, 3 December 2026

Scottish Golf's club finder (595 entries) was checked against the clubs table: 401 matched an active
row and 164 are the same course under another name or members' clubs sharing a listed course (the
several clubs at Carnoustie, St Andrews, Montrose and elsewhere). Eleven missing clubs were added
with ids `sg-...` and source `scottishgolf` (`scotland-clubs-2026-12-03.csv`): Muirfield, Ballater,
Dalmunzie, Fort William, Innellan, Muthill, Polkemmet and Powfoot confirmed on their own sites, and
Gatehouse, Isle of Seil and Strathtay from a current Scottish Golf listing (their sites refused our
fetcher, are on DotGolf, or show only a loading page). Muirfield's row matches the app's built-in
Muirfield, which stands in for it. Hole counts only where the club says so (Ballater 18, Dalmunzie 9,
Innellan 9). Left to check: Polmont Golf Club (Braes Golf Centre now runs on its site), Cabot
Highlands' second course (Old Petty), Torrance Park (inactive, still on Scottish Golf's list), Caird
Park and Camperdown in Dundee (not in the table; golfdundee.co.uk didn't answer) and Rhodes (North
Berwick). Fort William, Muthill and Stewarton's own domains turned out to be built on DotGolf; six
requests were made before this was noticed, and they're not fetched again.

## Ireland opens, 3 December 2026

First opens pass for Ireland: 353 clubs (266 Republic, 87 Northern Ireland) with a website and no
future opens; 321 homepages read. Irish clubs list most opens on BRS and similar systems (47 clubs
link only there, never fetched), so few come from the clubs' own pages. 27 opens added at three
clubs (`ireland-opens-2026-12-03.csv`): Lee Valley's 18 Monday Open Singles (May to September 2027),
Killeen Castle's 7 December opens (euro fees in the notes as written, entry links to its tee
sheet as the club gives them) and Portarlington's 2 Wednesday Open Singles. Held back: Corrstown's 10
(shown through an IntelligentGolf widget), invitationals, members' prizes, Connemara's list with no
year, and 2026 or 2025 lists (Mount Wolseley, Ballinascorney, Galgorm, Birr). MyClubAccount added to
the blocked list. 32 sites unreachable. The 26 Republic clubs added today weren't in this run.

## English clubs, 3 December 2026

England Golf's club list (1,813 entries) was checked against the clubs table: about 1,570 matched an
active row, 94 are the same course under another name, an artisans' club or a members' club at a
listed course, and 103 are indoor centres, driving ranges or not confirmed as golf clubs. 32 missing
clubs were added with ids `eg-...` and source `englandgolf` (`england-clubs-2026-12-03.csv`), each
confirmed on its own site or a current listing, with hole counts only where the club says so.
Thirteen are held back because only England Golf lists them (Allerthorpe, Beccles, Brackenwood,
Bradley Park, Castlefields, Club Rhs, Gosfield Lake, Hope, Kingweston, Links Country Park, Moore
Place, Perivale Park, Windsor Great Park). Ham Manor (`osm-w26634395`) was shown again: its own site
describes its 18 hole Harry Colt course. Left to check: Chadwell Springs and Wrangaton (hidden, but
England Golf still lists them), Reading Golf Club at its old Emmer Green site, Meon Valley named
"Britannia Hotels" (`osm-w99002667`), and renamings (The Heron; Farnham Park to South Buckinghamshire;
Maidenhead to Mill Ride). The 19 Isle of Man and Channel Islands clubs on the list were left out.

## South East, London and East opens, 3 December 2026

Opens pass for 459 clubs in the South East, London and the East of England with a website and few
or no future opens: 367 homepages read, 88 unreachable after a retry. 52 opens added at 13 clubs
(`south-east-opens-2026-12-03.csv`), led by Halesworth (9), Waterlooville (7), Barton on Sea (6),
Goring (5) and Aspley Guise (5). Dropped: everything from five sites built on booking platforms
(Berkhamsted, Fulwell, Mid Herts, Skylark, West Hill), and Goring's "save the date" Men's Scratch
Open. The fetcher now refuses any club site whose pages load DotGolf, IntelligentGolf or ClubV1
assets or say they are powered by them (`PLATFORM_BUILT` in `tools/common.py`). Entry links that the
club's own page gives are kept even where they point at the club's booking system: golfers enter
there, and the link is never fetched.

## Opens at the clubs added today, 3 December 2026

The 52 clubs added today in Ireland, Scotland and Wales were checked for opens. Fort William and
Muthill (DotGolf sites) were left out before fetching; 44 of the other 50 homepages were read, and
City of Derry, Ballater, Creigiau and Raglan were refused as platform-built. Six opens added at St
Mellons from its 2027 open events page (`new-clubs-opens-2026-12-03.csv`), visitor fees with members'
prices in the notes. The Men's Seniors Open Day plays in fours of three visitors and one member,
which the club sets up; visitors enter directly. Nothing dated after today at the others: Cushendall
lists members' days only, Castlerosse has postponed single opens, Swansea Bay's calendar is empty,
Ballybofey and Stranorlar's open days are in its 2026 list and have passed, and Powfoot's pages
showed a bot check.

## North West opens, 3 December 2026

Opens pass for 162 North West clubs with no future opens: 107 homepages read, 28 sites refused as
built on booking platforms, 26 unreachable (a retry gained nothing). 28 opens added at four clubs
(`north-west-opens-2026-12-03.csv`): Ulverston 15 (three left in its 2026/7 winter series and its
2027 summer opens), Blackburn 9 (its page is headed "Open Competitions (2027)"), Hillside 2 and
Woodside 2. A phone number for the professional was left out of Ulverston's notes. Carden Park was
dropped: a link on its site redirected to Golf Manager, a booking platform, which is now on the
blocked list. Title checks now treat en dashes and hyphens as the same.

## Midlands opens, 3 December 2026

Opens pass for 204 West and East Midlands clubs with no future opens: 157 homepages read (3 on a
retry), 21 sites refused as built on booking platforms, 2 blocked by robots.txt. 12 opens added at
Leominster (`midlands-opens-2026-12-03.csv`), each tagged "Open" with "2027" beside it on the club's
opens page. Most other clubs haven't published 2027 dates yet (Beedles Lake and Alfreton say so),
list only 2026 dates (Great Barr, Southwell, Brierley Forest, Cherwell Edge) or link their opens
straight to a booking platform. Left to check by hand: Radcliffe-on-Trent's "Opens 2027" page,
which builds its list with JavaScript. Serlby Park's site now redirects to a holiday company.

## Yorkshire and North East opens, 3 December 2026

Opens pass for 193 clubs in Yorkshire and the Humber and the North East with no future opens: 135
homepages read, 22 sites refused as built on booking platforms (Gosforth, Halifax, Hexham, Leeds,
Ponteland, Whitley Bay, Hartlepool and others), 36 unreachable after a retry (Roundhay, Tynemouth,
South Shields, Spofforth and Marsden among them: worth another try). 22 opens added at three clubs
(`yorkshire-north-east-opens-2026-12-03.csv`): Brancepeth Castle 11, Lindrick 6 and Ganton 5.
Held back: Hickleton's "Open days 2027" list (its weekdays fit 2026, so it is last year's list
relabelled), Lindrick's events shared with other clubs, Bentham's 2027 list (months only), and
Burstwick, Masham and Darlington, whose opens are only on booking platforms or Golf Empire.

## Open club questions settled, 4 December 2026

The questions left by the 3 December club checks were settled from clubs' own sites, councils, owners
and England Golf or Scottish Golf listings (`club-questions-2026-12-04.csv`). Added: Beccles (9
holes), Bradley Park Golf Course (18), Castlefields and The Links Country Park Hotel and Golf Club (9),
with England Golf's coordinates; mobile numbers were left off. Shown again: Chadwell Springs Golf
Centre (McMullen's lists its par 3 course). Hidden: Reading Golf Club's old Emmer Green course (the
club moved to The Caversham in 2021) and the old Maidenhead course (members' last round there was on
31 December 2025). Renamed as the clubs write them: The Caversham, The Maidenhead Golf Club (at Mill
Ride), South Buckinghamshire Golf Centre (now 12 holes), The Heron Country Club, Meon Valley Hotel,
Spa & Golf, Braes Golf Centre (on the old Polmont site) and Cabot Highlands (36 holes, with Old Petty
open since May 2026); hosts on their future opens follow. Not added: Brackenwood (closed 2022), Moore
Place (2019), Perivale Park (2024), Caird Park (2025), Camperdown (2020) and Rhodes (plays at the
Glen). Still held back for lack of a current own-site check: Allerthorpe, Club Rhs, Gosfield Lake,
Hope, Kingweston, Windsor Great Park, and Wrangaton and Torrance Park (left hidden). Four club
homepages turned out to be built on booking platforms when opened; nothing from them was used.

## Courses on the map but not in the table, 4 December 2026

All 3,752 golf courses mapped in OpenStreetMap in the UK and Ireland (via the maps.mail.ru Overpass
mirror, as the main servers were unreachable) were compared with the clubs table by position. 106
mapped courses more than 1.5 km from any listed club, after leaving out pitch and putt, driving
ranges, footgolf and overseas territories, were checked against the courses' own sites
(`map-gap-courses-2026-12-04.csv`). Nine added with their map ids: North Wales Golf (St Asaph),
Cloughaneely Golf Club, Ballymascanlon Golf Club, Ashford Castle, Riverside Golf Club
(Ravenstonedale), The Wee Course (Windygates), and the 9 hole courses at Benone, Grange Leisure Park
and Lakeland Leisure Park. Held back: Castlefields (already added today), Hereford Leisure Centre
(only a search snippet seen), Rosedale Abbey (its site says the course is closed but playable with
an honesty box) and Park House (hotel guests only). 22 were not courses (schools, estates, ranges),
six have closed, and 65 couldn't be confirmed. The four national bodies' club finders are built on
DotGolf, so they can't be used as evidence; their homepages were opened once before this was noticed.

## Likely courses rechecked, 4 December 2026

Twenty courses that looked real but weren't confirmed were checked again on their own or their
operators' sites (`likely-courses-2026-12-04.csv`). Added: Knighton Golf Club (9 holes, its new site
says the course is open), Hereford Leisure Centre Golf (9 holes, Halo Leisure's page) and Allerthorpe
Golf & Country Park (9 holes, Prestige Country Parks' page; its separate golf page loads BRS and was
not used). Still not confirmed, mostly because their sites are gone, blocked or out of date: Gosfield
Lake, Kingfisher, Navan, Maine Valley, Ballaghaderreen, Killin Park, Carnbeg, Skeabost, Dolgellau,
Highley, Foulford Inn, Old Rectory, Cedar Falls, Club Rhs, Hope, Kingweston and Windsor Great Park.
