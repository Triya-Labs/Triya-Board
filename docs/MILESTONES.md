# Milestone gates

Four points where Shubham checks what tests cannot. Each takes about 15–30 minutes on staging,
https://triya-board-staging.openengtools.com, which always runs `main` (docs/DEPLOY.md), or on a
local build while nothing is deployed (`npm run build && npm run preview`).

**How a gate works.** The session that finishes the gating phase opens a GitHub issue titled
"Milestone M<n>" with the checklist below and assigns it to Shubham. Since 2026-12-05 development
does not wait for it (DECISIONS D-002): the next phase starts anyway, and the check can be done
whenever it suits. Close the issue when it passes. If something fails, comment on the issue or
tell Claude what you saw; the fix goes in as a small PR of its own.

---

## M1 — Daily use begins (after Phase 2)

Everything later is stored in the format laid down here, so this is the moment to be sure it holds.

- [ ] The live site opens. First visit lands on a blank canvas.
- [ ] Install it (Chrome or Edge: install icon in the address bar). The installed app opens.
- [ ] Right-click the app icon: "New quick sketch" is offered and works.
- [ ] Draw something with text and a pasted image. Close the app. Reopen. It is all there.
- [ ] Turn off Wi-Fi. The app still opens and saves. Turn Wi-Fi back on.
- [ ] Create a project with a number prefix, two nested folders and a few boards. Move a board to
      another folder and to Unfiled.
- [ ] Delete a folder, find it in the Trash, restore it.
- [ ] Search finds a board by a word written on its canvas.
- [ ] Drop a `.excalidraw` file from excalidraw.com onto the app. It opens as a new board.
- [ ] Copy shapes in excalidraw.com and paste them into a board.
- [ ] Open the same board in two windows. The second is read-only until you take over.
- [ ] Browser dev tools → Network: while drawing, nothing is requested from any other site.
- [ ] Start using it for real sketches from today.

## M2 — PDFs you would send (after Phase 6)

The primary job of the product. Use real sketches of your own, not test drawings.

- [ ] Place a sheet, issue Rev A, export the PDF. Open it in Acrobat or your usual viewer.
- [ ] Zoom to 800 %. Lines stay sharp. Text stays sharp.
- [ ] Select and copy text from the PDF. Search for a word. Both work.
- [ ] Compare the PDF with the canvas side by side: text position, wrapping, arrowheads, fills.
- [ ] Try a hand-drawn-style sketch. It looks the same in the PDF.
- [ ] Print one sheet at full size, or check the page size in the viewer's document properties.
- [ ] The file name and the PDF's document properties show number, revision and title.
- [ ] The title strip reads correctly: revision, date, sheet X of Y.
- [ ] Draw something across a sheet edge. The preview flags it. The PDF clips it.
- [ ] Change the board after issuing. The banner says "Draft – changes since Rev A" and an export
      is marked DRAFT.
- [ ] Withdraw the latest revision; restore an older one; open one as a new board.
- [ ] Turn on dark mode and issue. The PDF is still on white.
- [ ] Open the fidelity report from the latest CI run and skim the side-by-side images.
- [ ] Verdict: would you attach this to an email or an RFI without redrawing it?

## M3 — Real PDFs, real backups, real devices (after Phase 9)

- [ ] Insert pages from a real drawing PDF as reference images. Zoom in. Small text is readable.
- [ ] Insert an A3 page as a sheet background, mark it up, issue it. The stamp is there and can be
      moved to a clear area.
- [ ] Insert an A1 or A0 page whole. The warning appears. Crop a region instead. It is sharp.
- [ ] Do the same insert on an iPad. It completes and the image is not blank.
- [ ] Check the storage meter before and after a few large inserts. The numbers make sense.
- [ ] Export everything as a zip. Unzip it. The folders are readable, each `.excalidraw` opens in
      excalidraw.com, each revision has its PDF.
- [ ] Import that zip. A copy appears; nothing is merged or overwritten.
- [ ] On an iPad, back up everything. The zip is in the Files app, under Downloads, and imports
      back as a copy. The storage meter shows a percentage, not only megabytes.
- [ ] Chrome or Edge: link a folder. It fills. Edit a board; the file in the folder changes shortly
      after.
- [ ] Close and reopen the browser. The mirror resumes, or asks once to resume.
- [ ] On a work laptop that blocks folder access, the app still works without the mirror.
- [ ] The backup status is always visible and tells the truth.

## M4 — Ready for the trial (after Phase 12)

The PRD's own success criteria.

**Tablet acceptance test (PRD §2).** On an iPad with an Apple Pencil and no keyboard:

- [ ] Quick sketch
- [ ] Place a sheet
- [ ] Issue a revision
- [ ] Export the PDF
- [ ] Insert a PDF page

If canvas pen or touch input fails here, that counts as evidence for the fork decision in PRD §5.
Tell Claude what failed.

**Speed (PERF-1).** Same machine, excalidraw.com and Triya Board side by side:

- [ ] Cold start to a drawable canvas is not slower.
- [ ] Drawing and panning on a busy board feel no slower.

**Whole product.**

- [ ] Annotation tools: dimension line, leader, revision cloud, balloon. Grid and snap.
- [ ] Starter library and personal library; export and re-import a library file.
- [ ] Open a Triya Board `.excalidraw` in excalidraw.com: everything is there as ordinary shapes.
- [ ] Feedback opens your email program. Needs the Actions variable `VITE_FEEDBACK_EMAIL` (one
      address) before the build you check; without it the app shows no feedback control.
- [ ] About (canvas menu or home screen): version, licence, privacy and limits read right.
- [ ] Install: in Chrome or Edge from the home screen's "Install the app"; on the iPad with Share,
      Add to Home Screen. The installed icon offers "New quick sketch".
- [ ] "Reload to update" after a new build is deployed keeps the last stroke you made.
- [ ] On the iPad held upright, the board bar has its own row above the tools, and the backup
      status shows under the open library.
- [ ] On a phone, the notice appears.
- [ ] Gate (PRD §9): do you prefer it over Excalidraw for all sketching?
- [ ] Go-ahead for the private trial with colleagues.

---

## Second cycle: UI redesign and Explorer (REDESIGN.md)

Same way of working: the issue is opened by the phase that reaches the gate. U1 pauses the next
phases if Shubham chose that (REDESIGN.md Q2); U2 and U3 do not.

## U1 — The look (after Phase 13)

On staging, or the screenshots shared in the thread.

- [ ] Open `/dev/gallery` on a local e2e build, or look at the gallery screenshots: buttons,
      menus, toasts, tabs, chips, dialogs. They look like they belong next to Excalidraw.
- [ ] The same in dark mode.
- [ ] Open a board: the existing bar and panels already use the new colours, font and corners.
- [ ] A dialog (for example "Title and number…") has a × in its header and fits on the iPad.
- [ ] With a stored dark theme, reload: no white flash.
- [ ] On the iPad: buttons are easy to hit with a finger.
- [ ] Verdict: "looks right, go on", or what to change.

## U2 — Canvas and Explorer (after Phases 15 and 17)

- [ ] On a 13–15" laptop screen: open Library, Sheets and Revisions one after another. Only one
      shows at a time; nothing covers the annotation tools, the toolbar or the bottom buttons.
      Pin the panel: the drawing makes room for it.
- [ ] A new blank board shows the "Start drawing anywhere" line; it goes once you draw.
- [ ] The title, number and "Saved" sit top-left; the PDF button top-right; style, grid and snap
      bottom-right.
- [ ] Edit an issued board: the word next to the title turns to "Draft · since Rev A".
- [ ] Rename the board by double-clicking its title.
- [ ] Pick the dimension tool: a line tells you what to do next, and Esc cancels.
- [ ] On Home, make a project, a folder in it and a sub-folder, without opening any dialog.
- [ ] Drag a board into a folder with the mouse; drag a folder into another with a finger on the
      iPad; press Undo on the toast.
- [ ] Select three boards and move them in one go; delete two folders and undo.
- [ ] Rename with F2; walk the tree with the arrow keys.
- [ ] Drop a `.excalidraw` file onto a folder: the new board is in that folder.

## U3 — Ready to release 1.1 (after Phase 22)

- [ ] On an empty board the PDF menu explains what is missing; with a drawing and no sheet,
      "Issue revision…" helps you place a sheet first.
- [ ] "Download draft PDF" and "Download issued PDF" are never confused; the Revisions panel
      reads as a history.
- [ ] The word next to the title explains saved, backup and mirror in one place.
- [ ] Home: cards with pictures of your boards; the list view of a project reads like a drawing
      register; search shows why each board matched.
- [ ] From inside a board, open the Explorer and switch to another board; Ctrl+P to jump to one.
- [ ] Light and dark, desktop and iPad: nothing looks out of place.
- [ ] The five tablet flows on the iPad with a pencil still work.
- [ ] Short test with up to five colleagues, without help: find a board, mark up a PDF, make a
      draft PDF. Aim: four of five manage, nobody issues a revision by accident.
- [ ] Start-up and drawing still feel as fast as excalidraw.com.
- [ ] When happy: create the `v1.1.0` tag and run Release (DEPLOY.md). Claude never does this.
