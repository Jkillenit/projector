# AL demo script

Demo Day: Monday, November 30. Present in Demo mode from a laptop with `npm run dev` as **Maya**. There is no GitHub Pages link: Pages is off for this repo. Everything on screen is made-up demo data.

## Before you start

1. `git checkout v1.0-demo`, `npm install`, `npm run dev`. Open the address it prints in a fresh browser window (a private window works).
2. If AL opens on Home instead of "Pick a demo student", go to **Profile**, scroll to **Demo**, tap **Reset demo data**, then **Yes, reset the demo**.

## The demo path (7 steps)

Say the words in quotes. Tap the words in **bold**.

1. **Sign in.** Tap **Maya**, then **Go to Home**.
   "Maya is a freshman. She signs in once, and AL already knows her classes and what she likes."
2. **Home.** Point to the ask box, **Campus resources** and the map at the top. Scroll to **On campus this week**: Hack Night says **For you** because Maya likes coding.
   "Help comes first. Homework is still here, just below."
3. **Ask.** Tap **Ask** and type: `I'm failing 126`
   AL shows MATH 126 tutoring: when, where, and how to sign up.
   "It is not a chatbot guessing. It is rules we wrote, so it gives the same answer every time."
4. **Show on map.** On the MATH 126 card, tap **Show on map**. The map flies to Lloyd Hall and opens its panel.
   "She knows exactly where to walk."
5. **Classes.** Tap **Classes** in the side menu. MATH 126 says **Needs a look** and shows its tutoring right on the card. The grade stays hidden until she taps **Show grades**.
   "AL notices before Maya has to ask."
6. **Campus.** Tap **Campus**. Tap **Writing center**: it shows "4.7 out of 5 from 3 ratings (demo ratings, made up)". Tap **Rate it**, pick **5**, tap **Save**. It becomes 4.8 from 4. Scroll to **Clubs that fit you**. On **Midnight Coders**, tap **Subscribe to newsletter**. The confirm box shows exactly what would be sent (her email and phone). Tap **Subscribe**. It says **Subscribed**.
   "Nothing leaves without her tap, and she sees every word that would go."
7. **Calendar.** Tap **Calendar**, then tomorrow's date (the box after today's, even if it is in next month's gray row). Hack Night is marked **For you**. Tap the day after: Resume Review Drop In has no description, so AL says "No description yet. From UA's calendar." with a **See details** link.
   "Her classes, her campus and her free time, in one place."

After the demo: **Profile**, **Reset demo data**, **Yes, reset the demo**.

## What is real and what is mocked

| Part | In this demo | In the real app |
|---|---|---|
| Students, classes, grades, homework | Made up (`src/demo/`) | Read from Blackboard, GET only, kept on the student's computer |
| Ask guide | Real rules, same as the app. No AI and no LLM | Same |
| Campus resources and steps to get in | Real UA offices, checked by hand | Same |
| Tutoring times and places | Made up (`src/demo/demo-day.seed.json`) | From a tutoring connection, not built yet |
| Ratings | Made up, labeled "demo ratings". Yours stays in this browser | Not built. Would need a shared server and moderation |
| Newsletter subscribe | Mock. Nothing is sent. AL only remembers that you tapped | Would send only email (and phone if set), after the same confirm box |
| Maya's email and phone | Made up (`example.com`, 555 number) | The student types their own in Profile |
| Clubs and events | Made up, marked "(demo)" | The SOURCE and UA's calendar, public data, signed out |
| Map | Real campus shapes from OpenStreetMap. Pins come from the demo data | Same map, real pins |

All demo data added for Demo Day is in one file: `src/demo/demo-day.seed.json` (tutoring, ratings, sample contact details). It is marked `"demo": true`.

## How to reset

**Profile**, scroll to **Demo**, **Reset demo data**, **Yes, reset the demo**. This clears every change in this browser: completed homework, Maya's profile, your ratings and your newsletter subscriptions. AL goes back to "Pick a demo student".

## Ask lines

Type these in Ask exactly as written. The guide is scripted rules, not a live AI, so each line gets the same answer every time. A test (`src/features/guide/demoScript.test.js`) reads this table and fails if an answer changes. If you change a line here, run `npm test`.

The line marked **main** is the one we use in the demo path. It must not mention stress, anxiety or feeling overwhelmed: those words send the guide to the Counseling Center on purpose, which is the right answer for a real student but not the tutoring demo.

| Line | Answer | First card |
|---|---|---|
| I'm failing 126 (**main**) | course | MATH 126 |
| Study help before my MATH 126 exam | course | MATH 126 |
| I'm failing 101 | which_course | ENGL 101, CH 101, PSY 101 |
| I'm failing 221 | course_none | MATH 126 |
| Someone to read my ENGL 101 essay | matched | writing-center |
| I need help with my essay | matched | writing-center |
| Find a club for coding | matched | org-midnight-coders |
| How do I get extra time on exams? | sensitive | disability-services |
| I'm not okay and I don't know who to talk to. | crisis | 988 |
| Who do I talk to about a late drop refund? | not_sure | directory |

What the answers mean:

- **course**: that class's tutoring (when, where, how to sign up, Show on map), then tutoring for any class. First card is the class.
- **which_course**: "Which one?" with a chip for each of Maya's classes with that number.
- **course_none**: the class is not one of Maya's, so AL lists the classes that have tutoring (first card is the first chip), then tutoring for any class.
- **matched**: one to three campus resources or clubs. First card is the top one.
- **sensitive**: one official office, and nothing is saved.
- **crisis**: 988 and the Counseling Center, before anything else.
- **not_sure**: the full directory and who to ask.
