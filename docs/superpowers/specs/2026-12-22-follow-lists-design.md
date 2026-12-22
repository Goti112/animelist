# Followers and following lists

**Why:** a profile shows "3 followers · 5 following" but nobody can open them; one's own lists only appear at the side of Activity (at the very bottom on a phone).

## What it does

- The two numbers on a profile link to `/u/<username>/followers` and `/u/<username>/following`: one screen with two tabs and their counts.
- Whoever can see a profile can see its lists, also without an account. A private profile keeps its lists private.
- Each row links to the person's profile and has the Follow button. It is missing for visitors without an account, on oneself, and on private people one does not follow yet (they cannot be followed). On one's own followers there is also Remove.
- On someone else's lists, people with a private profile are not named, only counted: "And 2 private profiles". Owners see everybody.
- Empty lists say so. Search engines are asked not to index these pages.

**Not included:** changes to Activity, asking to follow, notifications, paging (Activity does not page these lists either).

## Approaches

- **Own pages (chosen):** they can be linked, "back" works, and they fit a phone.
- A dialog over the profile: no address of its own and more client code.
- Only a link to Activity: would not work for other people's lists.
