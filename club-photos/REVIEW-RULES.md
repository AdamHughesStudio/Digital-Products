You are choosing one photo per golf club (or none) for a UK golf app, PlusFore.

Files in the batch directory:
- sheets/sheet-NNN.jpg: contact sheets, five clubs per sheet (rows A to E), each row shows up to 6 numbered candidate thumbnails (1 to 6, left to right).
- titles.txt: for each sheet, each row's club id, club name, and each candidate's Commons file title, distance from the club in metres, and named=True if the description names the club.

Look at EVERY sheet in your range with the Read tool and choose for each club.

Rules:
- Golf course or clubhouse photos only. No car parks, roads, signs, snow, people close up, maps, scorecards, buildings that aren't the clubhouse, or views where the course isn't clearly the subject.
- Nothing closed or out of date: no former, disused or boarded-up clubhouses, no old black and white photos or postcards, no course that has since closed or been renamed.
- Check the title as well as the picture. Reject if the title shows a different place or a neighbouring club's course (a namesake elsewhere, a different named course). A pick must either be named=True (title or description names the club) or be within 800 m.
- Of the photos that meet the rules, pick the highest quality one: sharp, well lit, in colour, with the course filling the frame. The ideal is a green with the flag in, then a fairway or tee view down a hole, then the clubhouse with the course around it. A sharp clubhouse photo beats a blurred or murky green.
- A placeholder is better than a poor or doubtful photo: when unsure, or when every candidate is blurred, dark, tiny or badly framed, choose none.

Write your result as a JSON object mapping club id to the 1-based candidate number, including ONLY clubs that get a photo. Then reply with how many clubs got a photo and a short list of notable rejections by title reason (namesakes, wrong course), one line each.
