# LinkedIn Helper — Smoke Tests (MS5 Baseline)

Run these after ANY change (especially MS6+).

## Setup
- Chrome → Extensions → Developer mode ON
- Load unpacked → select the `extension/` folder
- Open LinkedIn in a normal tab (not incognito unless enabled)

## Test 1 — Feed post
1. Scroll feed and find any post
2. Confirm “Suggest” button appears between Comment and Repost
3. Click Suggest → overlay opens
4. Post text loads into overlay (verify it matches the post)
5. Click Generate suggestions (mock) → suggestions appear
6. Select a suggestion → Edit box appears
7. Click Insert into LinkedIn → comment composer contains the text (no auto-submit)

## Test 2 — Post page
1. Open a single post permalink page
2. Repeat steps 2–7 above

## Test 3 — All Activity page
1. Go to a profile → Activity → Posts
2. Repeat steps 2–7 above

## Test 4 — Multi-click stability
1. Click Suggest on Post A → overlay shows Post A text
2. Click Suggest on Post B → overlay updates to Post B text (no stale content)
3. Generate → suggestions refresh correctly

## Test 5 — Close behaviour
- Press ESC closes overlay
- Re-open via Suggest works again

## Expected result
All tests pass with no console errors.
