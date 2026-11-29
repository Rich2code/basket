# Basket — shared TODO

Working list for Richard + Cursor. Check items off as we ship them.

## Now / next

- [ ] **Navigate to shop** — button that opens maps/directions to the recommended (or chosen) shop
- [ ] **Autocorrect** — suggest / fix item names against the grocery catalog while typing
- [ ] **Suggestions when adding** — typeahead / recent / catalog picks as you add an item
- [ ] **History-based suggestions** — suggest items from what this user (or list) has added before, not only catalog
- [ ] **Quantity — “how much?”** — when adding, ask amount (e.g. 2, 500g, 1 pint). Exact UX TBD
- [ ] **Check-off slide animation** — ticked item pops out, then slides past the open rows down to the checked stack at the bottom
- [ ] **Swipe to delete** — swipe list rows to remove (keep tap-delete as fallback)
- [ ] **Real shop logos** — replace placeholder/text shop marks with proper brand logos
- [ ] **List-first hierarchy** — keep Basket feeling like a perfect shopping list first; shop advice should help without overpowering the list
- [ ] **Receipt dock stands out** — primary CTA stronger (type, weight, contrast) so “go get the answer” is obvious
- [ ] **Best shop stands out** — surface the overall winner clearly on the list/dock; keep row-level prices quiet. Exact £ / diffs live on Receipt
- [ ] **Receipt shop picker ranked** — when switching shops on the receipt, order best → worst by overall score (price + distance + transport + prefs, same ranking as recommendations)
- [ ] **Remove Receipt from top bar** — dock (and/or in-flow) is enough; header stays invite + settings
- [ ] **Home with lists?** — landing / home that holds multiple lists (Weekly, BBQ, etc.) instead of one forever-list
- [ ] **Real shop coverage** — use actual nearby store locations / branches, not only demo shop assumptions
- [ ] **Live / better price data** — move beyond demo catalog where possible
- [ ] **Real shop distances** — Maps / Places / routing, not demo km
- [ ] **Map more minimal** — cleaner, calmer map UI with less visual noise and more product feel
- [x] Share list with someone else (PeerJS invite links + live sync)
- [ ] Durable cloud sync later (optional; invites work without accounts now)
- [ ] Rename repo / brand if Basket doesn’t stick
- [x] **Checked to bottom** — done items always sink under open ones
- [x] **Filter by** — Newest / A–Z / Z–A for open items (checked still at bottom)
- [ ] **Categories?** — group by aisle / type (dairy, produce, etc.)?

## Done

- [x] MVP list + demo UK prices + preferred shops / clubcards
- [x] GitHub repo + Pages (`https://rich2code.github.io/basket/`)
- [x] Light / dark mode (paper light / charcoal dark)
- [x] Onboarding (distance, shops, clubs, trip style) + mirrored in Settings
- [x] Receipt view for overall shop basket
- [x] Replace heavy green background with neutral paper theme
- [x] Map + horizontal distance slider + transport preference
- [x] Receipt “cheaper elsewhere” / could-save breakdown
